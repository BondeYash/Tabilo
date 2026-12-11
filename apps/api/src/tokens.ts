import {createHash,randomBytes} from 'node:crypto'
export const issue = () => randomBytes(32).toString('base64url')
export const digest = (value:string) => createHash('sha256').update(value).digest('hex')
export const valid = (value:unknown):value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
