-- MySQL compatibility functions, mirrored in the `compat` schema.
-- Applied once per Supabase project by scripts/apply-supabase-schema.mjs.

CREATE SCHEMA IF NOT EXISTS compat;

-- MySQL UTC_TIMESTAMP(): current UTC wall-clock time.
CREATE OR REPLACE FUNCTION compat.utc_timestamp() RETURNS timestamp
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'utc') $$;

-- MySQL CURDATE().
CREATE OR REPLACE FUNCTION compat.curdate() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'utc')::date $$;

-- MySQL UUID() (text form, like the app's char(36)/varchar columns).
CREATE OR REPLACE FUNCTION compat.uuid() RETURNS text
LANGUAGE sql VOLATILE AS $$ SELECT gen_random_uuid()::text $$;

-- MySQL TIMESTAMPADD(unit, n, ts) for the units the app uses.
CREATE OR REPLACE FUNCTION compat.timestampadd(unit text, n numeric, ts timestamp) RETURNS timestamp
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE lower(unit)
    WHEN 'second' THEN ts + make_interval(secs => n)
    WHEN 'minute' THEN ts + make_interval(mins => n)
    WHEN 'hour' THEN ts + make_interval(hours => n)
    WHEN 'day' THEN ts + make_interval(days => n)
    WHEN 'week' THEN ts + make_interval(weeks => n)
    WHEN 'month' THEN ts + make_interval(months => n::int)
    WHEN 'quarter' THEN ts + make_interval(months => (n * 3)::int)
    WHEN 'year' THEN ts + make_interval(years => n::int)
    ELSE ts
  END
$$;

-- MySQL IF(cond, a, b) (ternary, not plpgsql IF).
CREATE OR REPLACE FUNCTION compat.mysql_if(cond boolean, a anyelement, b anyelement) RETURNS anyelement
LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN cond THEN a ELSE b END $$;

-- MySQL DATE_FORMAT(ts, fmt): translates the common % tokens to to_char.
CREATE OR REPLACE FUNCTION compat.date_format(ts timestamp, fmt text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  out_fmt text := '';
  i int := 1;
  ch text;
  tok text;
BEGIN
  IF ts IS NULL THEN RETURN NULL; END IF;
  WHILE i <= length(fmt) LOOP
    ch := substr(fmt, i, 1);
    IF ch = '%' AND i < length(fmt) THEN
      tok := substr(fmt, i + 1, 1);
      out_fmt := out_fmt || CASE tok
        WHEN 'Y' THEN 'YYYY' WHEN 'y' THEN 'YY' WHEN 'm' THEN 'MM' WHEN 'c' THEN 'FMMM'
        WHEN 'd' THEN 'DD' WHEN 'e' THEN 'FMDD' WHEN 'H' THEN 'HH24' WHEN 'k' THEN 'FMHH24'
        WHEN 'h' THEN 'HH12' WHEN 'I' THEN 'HH12' WHEN 'i' THEN 'MI' WHEN 's' THEN 'SS'
        WHEN 'S' THEN 'SS' WHEN 'p' THEN 'AM' WHEN 'M' THEN 'FMMonth' WHEN 'b' THEN 'Mon'
        WHEN 'W' THEN 'FMDay' WHEN 'a' THEN 'Dy' WHEN 'j' THEN 'DDD' WHEN 'T' THEN 'HH24:MI:SS'
        WHEN 'F' THEN 'YYYY-MM-DD' WHEN 'w' THEN 'D' WHEN 'u' THEN 'IW' WHEN 'U' THEN 'WW'
        WHEN 'V' THEN 'IW' WHEN 'v' THEN 'IW' WHEN 'x' THEN 'IYYY' WHEN 'X' THEN 'IYYY'
        WHEN '%' THEN '%'
        ELSE '%' || tok
      END;
      i := i + 2;
    ELSE
      out_fmt := out_fmt || ch;
      i := i + 1;
    END IF;
  END LOOP;
  RETURN to_char(ts, out_fmt);
END
$$;

-- MySQL CONCAT(): NULL if any argument is NULL (Postgres concat ignores NULLs).
CREATE OR REPLACE FUNCTION compat.concat(variadic parts any[]) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  out text := '';
  p text;
BEGIN
  FOREACH p IN ARRAY parts LOOP
    IF p IS NULL THEN RETURN NULL; END IF;
    out := out || p;
  END LOOP;
  RETURN out;
END
$$;
