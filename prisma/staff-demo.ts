import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {PrismaClient} from '@prisma/client'
import {issue,digest,valid} from '../apps/api/src/tokens.ts'
async function provision(){
 await mkdir('.local',{recursive:true,mode:0o700})
 try{await writeFile('.local/staff-key',issue(),{flag:'wx',mode:0o600})}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
 const key=await readFile('.local/staff-key','utf8')
 if(!valid(key))throw Error('Invalid local staff key')
 const db=new PrismaClient()
 try{await db.staffMember.upsert({where:{keyHash:digest(key)},create:{keyHash:digest(key),tenantId:'demo',branchId:'pilot'},update:{}})}
 finally{await db.$disconnect()}
}
provision().catch(()=>{console.error('Could not provision local staff access');process.exitCode=1})
