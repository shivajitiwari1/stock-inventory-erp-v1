import {complete} from '@/lib/mfa'
import {audit,failure} from '@/lib/controlDb'
import type {NextRequest} from 'next/server'
export function POST(r:NextRequest){return complete(r).catch(async e=>{await audit('challenge','platform.mfa',null,'',{},'DENIED').catch(()=>{});return failure(e)})}

