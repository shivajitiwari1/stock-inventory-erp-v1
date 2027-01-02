/**
 * SQL compatibility layer: rewrites the MySQL-dialect SQL used by the
 * application into PostgreSQL dialect, preserving the exact identifier casing
 * defined by the schema catalog.
 *
 * Handled automatically:
 *  - `?` placeholders -> `$1..$n` (array params expand like mysql2)
 *  - bare identifiers -> canonical quoted casing from the catalog
 *  - table references after FROM/JOIN/INTO/UPDATE -> `<schema>."table"`
 *  - MySQL functions -> compat.* implementations (utc_timestamp, curdate, ...)
 *  - `interval 30 day` -> `interval '30 days'`
 *  - `INSERT IGNORE` -> `INSERT ... ON CONFLICT DO NOTHING`
 *  - double-quoted MySQL strings -> single-quoted strings
 */
import catalog from './catalog.json';

const COLUMNS = catalog.columns as Record<string, string>;
const AMBIGUOUS = new Set((catalog.ambiguous as string[]).map((a) => a.split(':')[0].trim()));

// MySQL functions with a compat implementation in the `compat` schema.
const COMPAT_FUNCTIONS: Record<string, string> = {
  utc_timestamp: 'utc_timestamp',
  curdate: 'curdate',
  date_format: 'date_format',
  timestampadd: 'timestampadd',
  uuid: 'uuid',
  if: 'mysql_if',
};

// Words that are never identifiers in this dialect (never quoted).
const KEYWORDS = new Set(`add all alter and any array as asc asymmetric authorization auto_increment
begin between bigserial binary both by cascade case cast check collate column commit concurrently conflict
constraint create cross current current_catalog current_date current_role current_schema current_time
current_timestamp current_user cursor database day decimal declare default deferrable deferred delete desc
distinct do drop else end enum escape except exclude excluded execute exists explain extension false fetch
filter first float following for force foreign freeze from full generated grant greatest group grouping having
hour identity if ignore ilike immediate in index initially inner insert int integer intersect interval into is
isnull join key last lateral leading least left like limit localtime localtimestamp match materialized minute
month natural next no none not nothing notnull null nullif nulls numeric offset on only or order ordinality
outer over overlaps partition placing position preceding precision prepare primary prior quarter range read
real recursive references refresh regexp reindex release rename repeatable replace reset restart restrict
returning revoke right rollback row rows schema second select sequence serial session_user set share show
similar skip smallint some sql stable start statement string table tablesample temp template then time
timestamp to trailing transaction treat trigger true truncate union unique unknown unlisten update user using
vacuum values variadic verbose version view when where window with without work xcube xml year zone
abort absent accessible action admin afterwards aggregate also always analyse analyze array_agg assignment
attribute backward before Berkeley bigint bit boolean c called called cardinality cent trust chr class
close cluster coalesce comments configuration connection constraints content continue conversion copy cost
csv cube current_xml cursor cycle data database datatype delimiters depend depth deserialize detach dictionary
disable discard document domain each else enable encoding encrypted end end_exec error event every except
exception exec external family forward found function functions global greatest handler header hold host
implementation import include including increment indent inherit inherits inline input insensitive instead
invoker isolation json json_array json_object label language large large_object last ldap leakproof level
listen load local location lock locked logged mapping matched maxvalue merge method mime modify move name
names nested new normalize normalized nothing notify nowait object objects octet of off oids old omit operator
option options ordering others out owned owner parallel parser partial pass_pass passing password plans policy
prepared preserve pretty privileges procedural procedures program publication quote raw reassign recheck
regclass regconfig regdictionary regnamespace regoper regoperator regproc regprocedure regrole regtype relative
rewind role rollup routine routines rule savepoint scalar scan scroll search second security serializable
server session set setof sets share show simple snapshot sql sqlstate standalone statement statistics stdin
stdout storage stored strict strip subscription substring support symmetric sysid system tables tablespace
target text t search tied transform trust t|type types uescape unbounded uncommitted unconditional unencrypted
unlogged until update user mapping valid validate validator value varying version view views volatile whitespace
within without work wrapper write xml xmlattributes xmlconcat xmlelement xmlexists xmlforest xmlnamespaces
xmlparse xmlpi xmlroot xmlserialize xmltable
`.split(/\s+/).filter((w) => /^[a-z_]{2,}$/.test(w)));

// Identifiers that must stay unquoted lowercase (special relation names).
const RELATION_WORDS = new Set(['excluded', 'new', 'old']);

// Function names that map to plain Postgres builtins (no compat wrapper).
const FUNCTION_MAP: Record<string, string> = {
  ifnull: 'coalesce',
  database: 'current_database',
  provision_tenant: 'platform.provision_tenant',
  drop_tenant: 'platform.drop_tenant',
};

export type SqlParam = unknown;

type Tok = { t: 'ws' | 'comment' | 'str' | 'num' | 'ident' | 'qident' | 'param' | 'iparam' | 'punct'; v: string; raw: string };

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_$]/;

function tokenize(sql: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < sql.length && /\s/.test(sql[j])) j++;
      out.push({ t: 'ws', v: sql.slice(i, j), raw: sql.slice(i, j) });
      i = j; continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      const j = sql.indexOf('\n', i);
      const end = j === -1 ? sql.length : j;
      out.push({ t: 'comment', v: sql.slice(i, end), raw: sql.slice(i, end) });
      i = end; continue;
    }
    if (ch === '#') {
      const j = sql.indexOf('\n', i);
      const end = j === -1 ? sql.length : j;
      out.push({ t: 'comment', v: sql.slice(i, end), raw: sql.slice(i, end) });
      i = end; continue;
    }
    if (ch === '/' && sql[i + 1] === '*') {
      const j = sql.indexOf('*/', i + 2);
      const end = j === -1 ? sql.length : j + 2;
      out.push({ t: 'comment', v: sql.slice(i, end), raw: sql.slice(i, end) });
      i = end; continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let j = i + 1;
      let value = '';
      while (j < sql.length) {
        const c = sql[j];
        if (c === '\\' && j + 1 < sql.length) { value += sql[j + 1]; j += 2; continue; }
        if (c === quote) {
          if (sql[j + 1] === quote) { value += quote; j += 2; continue; }
          j++; break;
        }
        value += c; j++;
      }
      out.push({ t: 'str', v: value, raw: sql.slice(i, j) });
      i = j; continue;
    }
    if (ch === '`') {
      let j = i + 1;
      let value = '';
      while (j < sql.length) {
        if (sql[j] === '`') { if (sql[j + 1] === '`') { value += '`'; j += 2; continue; } j++; break; }
        value += sql[j]; j++;
      }
      out.push({ t: 'qident', v: value, raw: sql.slice(i, j) });
      i = j; continue;
    }
    if (ch === '?') {
      if (sql[i + 1] === '?') {
        out.push({ t: 'iparam', v: '??', raw: '??' });
        i += 2; continue;
      }
      out.push({ t: 'param', v: '?', raw: '?' });
      i++; continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(sql[i + 1] ?? ''))) {
      let j = i;
      while (j < sql.length && /[0-9a-fA-FxX._]/.test(sql[j]) && !(sql[j] === '.' && !/[0-9]/.test(sql[j + 1] ?? ''))) j++;
      out.push({ t: 'num', v: sql.slice(i, j), raw: sql.slice(i, j) });
      i = j; continue;
    }
    if (IDENT_START.test(ch)) {
      let j = i + 1;
      while (j < sql.length && IDENT_PART.test(sql[j])) j++;
      const word = sql.slice(i, j);
      out.push({ t: 'ident', v: word, raw: word });
      i = j; continue;
    }
    const multi = ['->>', '<=>', '->', '<=', '>=', '<>', '!=', ':=', '||', '&&', '::', '!<', '!>'];
    const m = multi.find((op) => sql.startsWith(op, i));
    const v = m ?? ch;
    out.push({ t: 'punct', v, raw: v });
    i += v.length;
  }
  return out;
}

const significant = (tokens: Tok[], from: number, dir = 1): number => {
  let i = from + dir;
  while (i >= 0 && i < tokens.length && (tokens[i].t === 'ws' || tokens[i].t === 'comment')) i += dir;
  return i;
};

const CLAUSE_END = new Set(['where', 'group', 'order', 'having', 'limit', 'offset', 'union', 'except', 'intersect', 'returning', 'set', 'values', 'on', 'window', 'for']);
const TABLE_INTRO = new Set(['from', 'join', 'into', 'update', 'truncate', 'using']);

function canonicalIdentifier(raw: string): string {
  const lower = raw.toLowerCase();
  if (RELATION_WORDS.has(lower)) return lower;
  const exact = COLUMNS[raw] ? raw : undefined;
  if (exact) return exact;
  if (COLUMNS[lower]) return COLUMNS[lower];
  if (AMBIGUOUS.has(lower)) return lower;
  return raw;
}

const quoteIdent = (name: string) => '"' + name.replace(/"/g, '""') + '"';

export type RewriteResult = { text: string; values: SqlParam[] };

export function rewrite(sql: string, params: SqlParam[], schema: string): RewriteResult {
  const tokens = tokenize(sql);
  const cteNames = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].t !== 'ident' || tokens[i].v.toLowerCase() !== 'with') continue;
    let j = significant(tokens, i);
    while (j < tokens.length) {
      if (tokens[j].t === 'ident' && tokens[j].v.toLowerCase() === 'recursive') { j = significant(tokens, j); continue; }
      if (tokens[j].t !== 'ident') break;
      const nameTok = tokens[j];
      let k = significant(tokens, j);
      if (tokens[k]?.v === '(') { // optional column list
        let depth = 0;
        for (; k < tokens.length; k++) {
          if (tokens[k].v === '(') depth++;
          else if (tokens[k].v === ')') { depth--; if (depth === 0) { k = significant(tokens, k); break; } }
        }
      }
      if (tokens[k]?.t === 'ident' && tokens[k].v.toLowerCase() === 'as') {
        cteNames.add(nameTok.v.toLowerCase());
        // find matching close paren of the CTE body, then a comma?
        let depth = 0; let m = significant(tokens, k);
        if (tokens[m]?.v !== '(') break;
        for (; m < tokens.length; m++) {
          if (tokens[m].v === '(') depth++;
          else if (tokens[m].v === ')') { depth--; if (depth === 0) break; }
        }
        const after = significant(tokens, m);
        if (tokens[after]?.v === ',') { j = significant(tokens, after); continue; }
      }
      break;
    }
  }

  const values: SqlParam[] = [];
  const out: string[] = [];
  let paramIndex = 0;
  let expectTable = false;
  let depth = 0;
  const fromStack: boolean[] = [false];
  let insertIgnore = false;
  let pendingInsert = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.t === 'ws' || tok.t === 'comment') { out.push(tok.raw); continue; }
    const lower = tok.v.toLowerCase();

    if (tok.t === 'ident' && lower === 'insert') { pendingInsert = true; out.push(tok.v); continue; }
    if (tok.t === 'ident' && lower === 'ignore' && pendingInsert) { insertIgnore = true; pendingInsert = false; continue; }
    pendingInsert = pendingInsert && ['into', 'low_priority', 'high_priority', 'delayed'].includes(lower);

    if (tok.t === 'iparam') {
      // mysql2 identifier placeholder: an array expands to a quoted column list.
      const val = params[paramIndex++];
      if (expectTable) {
        expectTable = false;
        const qualify = (v: unknown) => quoteIdent(schema) + '.' + quoteIdent(String(v).toLowerCase());
        out.push(Array.isArray(val) ? val.map(qualify).join(', ') : qualify(val));
      } else if (Array.isArray(val)) out.push(val.map((v) => quoteIdent(String(v))).join(', '));
      else out.push(quoteIdent(String(val)));
      continue;
    }

    if (tok.t === 'param') {
      // mysql2 expands array params into a placeholder list (e.g. IN (?)).
      const val = params[paramIndex++];
      if (Array.isArray(val)) {
        if (val.length === 0) {
          values.push(null);
          out.push('$' + values.length);
        } else {
          const parts = val.map((item) => {
            values.push(item);
            return '$' + values.length;
          });
          out.push(parts.join(', '));
        }
      } else {
        values.push(val);
        out.push('$' + values.length);
      }
      continue;
    }

    if (tok.t === 'str') {
      // MySQL double-quoted strings become standard single-quoted strings.
      if (tok.raw.startsWith('"')) out.push("'" + tok.v.replace(/'/g, "''") + "'");
      else out.push(tok.raw);
      continue;
    }

    if (tok.t === 'num') { out.push(tok.raw); continue; }

    if (tok.t === 'punct') {
      if (tok.v === '(') { depth++; fromStack[depth] = false; if (expectTable) expectTable = false; }
      else if (tok.v === ')') { fromStack[depth] = false; depth = Math.max(0, depth - 1); }
      else if (tok.v === ',' && fromStack[depth]) expectTable = true;
      out.push(tok.v);
      continue;
    }

    // ident / qident
    let name = tok.v;
    if (tok.t === 'qident') {
      if (expectTable) expectTable = false;
      out.push(quoteIdent(canonicalIdentifier(name)));
      continue;
    }

    if (lower === 'interval') {
      const n = significant(tokens, i);
      const u = significant(tokens, n);
      if (tokens[n]?.t === 'num' && tokens[u]?.t === 'ident') {
        const unit = tokens[u].v.toLowerCase();
        const plural = unit.endsWith('s') ? unit : unit + 's';
        out.push(`interval '${tokens[n].v} ${plural}'`);
        i = u;
        continue;
      }
      out.push(tok.v);
      continue;
    }

    if (TABLE_INTRO.has(lower)) {
      expectTable = true;
      if (lower === 'from' || lower === 'using' || lower === 'join') fromStack[depth] = true;
      out.push(tok.v);
      continue;
    }

    if (lower === 'as') {
      out.push(tok.v);
      const a = significant(tokens, i);
      if (tokens[a]?.t === 'ident') {
        const alias = tokens[a].v;
        const al = alias.toLowerCase();
        if (!KEYWORDS.has(al) || RELATION_WORDS.has(al)) {
          for (let w = i + 1; w < a; w++) out.push(tokens[w].raw);
          out.push(quoteIdent(canonicalIdentifier(alias)));
          i = a;
        }
      }
      continue;
    }

    if (CLAUSE_END.has(lower)) {
      fromStack[depth] = false;
      expectTable = false;
      out.push(tok.v);
      continue;
    }

    if (tok.t === 'ident') {
      const next = significant(tokens, i);
      const nextIsParen = tokens[next]?.v === '(';

      if (expectTable) {
        expectTable = false;
        if (lower === 'pg_catalog' && tokens[next]?.v === '.') {
          // System tables are never tenant tables: keep `pg_catalog.name` as written.
          const table = significant(tokens, next);
          out.push('pg_catalog.' + quoteIdent(tokens[table].v.toLowerCase()));
          i = table;
          continue;
        }
        if (cteNames.has(lower)) { out.push(quoteIdent(name)); continue; }
        out.push(quoteIdent(schema) + '.' + quoteIdent(name.toLowerCase()));
        continue;
      }

      if (nextIsParen) {
        if (COMPAT_FUNCTIONS[lower]) {
          out.push('compat.' + COMPAT_FUNCTIONS[lower]);
          if (lower === 'timestampadd') {
            // TIMESTAMPADD(MONTH, n, ts): the unit is a bare word, not a string.
            const open = next;
            const arg = significant(tokens, open);
            const unit = tokens[arg]?.t === 'ident' ? tokens[arg].v.toLowerCase() : '';
            if (['second', 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year'].includes(unit)) {
              for (let w = i + 1; w <= open; w++) out.push(tokens[w].raw);
              out.push(`'${unit}'`);
              i = arg;
            }
          }
          continue;
        }
        if (FUNCTION_MAP[lower]) { out.push(FUNCTION_MAP[lower]); continue; }
        out.push(tok.v);
        continue;
      }

      if (COLUMNS[lower] || COLUMNS[name]) { out.push(quoteIdent(canonicalIdentifier(name))); continue; }
      if (KEYWORDS.has(lower)) { out.push(tok.v); continue; }

      out.push(quoteIdent(canonicalIdentifier(name)));
      continue;
    }

    out.push(tok.raw);
  }

  let text = out.join('');
  if (insertIgnore) {
    text = text.replace(/insert\s+into/i, 'insert into').replace(/;\s*$/, '') + ' ON CONFLICT DO NOTHING';
  }
  return { text, values };
}
