import {mkdir,open,readFile,writeFile} from 'node:fs/promises'
import {PrismaClient} from '@prisma/client'
import {hashPassword,temporaryPassword} from '../apps/api/src/accounts.ts'
const db=new PrismaClient()
async function provision(){
 const username='operator'
 if(await db.operatorAccount.findUnique({where:{username},select:{username:true}})){
  console.log('Operator account already exists. Existing credentials were not changed.')
  return
 }
 await mkdir('.local',{recursive:true,mode:0o700})
 const path=process.env.TABILO_OPERATOR_LOGIN_FILE || '.local/operator-login'
 const password=temporaryPassword()
 try{
  await writeFile(path,username+'\n'+password+'\n',{flag:'wx',mode:0o600})
 }catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
 const file=await open(path,'r')
 try{if(((await file.stat()).mode&0o077)!==0)throw Error('Operator login must be owner-readable only')}finally{await file.close()}
 const [localUser,localPass]=(await readFile(path,'utf8')).trim().split('\n')
 if(localUser!==username||!localPass||!/^[A-Za-z0-9_-]{24}$/.test(localPass))throw Error('Invalid local operator login')
 await db.operatorAccount.create({data:{username,passwordHash:await hashPassword(localPass)}})
 console.log('Operator account created. Its login is in the configured private file.')
}
provision().catch(()=>{console.error('Could not provision operator access');process.exitCode=1}).finally(()=>db.$disconnect())
