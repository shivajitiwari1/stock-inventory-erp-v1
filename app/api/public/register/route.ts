import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {query,transaction,check,failure} from '@/lib/controlDb';
import { rateLimit } from '@/lib/rateLimit';
import { asString } from '@/lib/validation';
import { encodeRegistrationMeta } from '@/lib/registrationMeta';


function validEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

/**
 * Public company registration. Creates a PENDING request only - a Super Admin
 * must approve it before any company/user is provisioned. Rate limited,
 * honeypot-protected and quota-capped.
 */
export async function POST(request: NextRequest) {
  try {
    const global = await rateLimit('public:register', 30, 3600_000);
    if (!global.ok) return NextResponse.json({ error: 'Too many registration attempts. Try again later.' }, { status: 429, headers: { 'Retry-After': String(global.retryAfterSeconds) } });

    const body = await request.json();

    // Honeypot: bots fill the hidden field.
    if (body.website) return NextResponse.json({ error: 'Registration rejected' }, { status: 400 });

    const companyName = asString(body.companyName, 255);
    const projectName = asString(body.projectName, 255);
    const adminName = asString(body.adminName, 255);
    const email = asString(body.email, 255)?.toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const country = asString(body.country, 100) ?? 'India';
    const gstin = asString(body.gstin, 15)?.toUpperCase();
    const planKey = asString(body.planKey, 30);
    const terms = body.terms === true;

    if (!companyName || companyName.length < 2) return NextResponse.json({ error: 'Company name is required' }, { status: 400 });
    if (!projectName || projectName.length < 2) return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
    if (!adminName) return NextResponse.json({ error: 'Administrator name is required' }, { status: 400 });
    if (!email || !validEmail(email)) return NextResponse.json({ error: 'A valid business email is required' }, { status: 400 });
    if (password.length < 8 || password.length > 200) return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
    if (!terms) return NextResponse.json({ error: 'Terms and privacy consent is required' }, { status: 400 });
    if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) return NextResponse.json({ error: 'GSTIN format is invalid' }, { status: 400 });

    const perEmail = await rateLimit(`public:register:${email}`, 5, 3600_000);
    if (!perEmail.ok) return NextResponse.json({ error: 'Too many registration attempts for this email.' }, { status: 429 });

    const code=String(body.companyCode||'').trim().toUpperCase()
    check(/^[A-Z0-9-]{2,40}$/.test(code)&&body.confirmPassword===password&&Buffer.byteLength(password)<=72&&!['role','status','companyId','price','portal'].some(key=>key in body),'Check company code and password confirmation',400)
    const passwordHash=await bcrypt.hash(password,12)
    await transaction(async db=>{
      const [policy]=await query("select value from policies where name='registration' for update",[],db)
      check(policy?.value==='open','Registration closed',409)
      const [plan]=await query('select versionId from site_plans where planKey=? and isActive=1 and userLimit>0 and trialDays>0',[planKey],db)
      check(plan,'Select an eligible published plan',400)
      const [count]=await query("select count(*) n from registrations where status in ('PENDING','CLARIFY')",[],db)
      check(count.n<20,'Registration queue full',429)
      const duplicate=await query("select id from companies where code=? or name=? union select companyId from registry where adminEmail=? union select id from principals where email=? union select id from registrations where status in ('PENDING','CLARIFY') and (email=? or companyCode=? or companyName=?)",[code,companyName,email,email,email,code,companyName],db)
      if(duplicate.length)return
      await query("insert into registrations (id,companyName,companyCode,companyType,industry,gstin,country,address,adminName,email,mobile,planKey,passwordHash,versionId,notes,consentAt) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,utc_timestamp())",[crypto.randomUUID(),companyName,code,asString(body.companyType,100),asString(body.industry,100),gstin,country,asString(body.address,1000),adminName,email,asString(body.mobile,30),planKey,passwordHash,plan.versionId,encodeRegistrationMeta(projectName)],db)
    })
    return NextResponse.json({status:'PENDING'},{status:201})
   } catch(e){
     const err = e as Error;
     console.error('Registration error:', err?.message, (e as any)?.code, (e as any)?.sqlState, err?.stack);
     return failure(e)
   }
}
