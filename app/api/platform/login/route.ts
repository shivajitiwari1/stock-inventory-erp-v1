import {begin} from '@/lib/mfa'
import {failure} from '@/lib/controlDb'
import type {NextRequest} from 'next/server'
export function POST(r:NextRequest){return begin(r).catch(failure)}

