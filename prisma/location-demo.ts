import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {PrismaClient} from '@prisma/client'
import QRCode from 'qrcode'
import {digest,issue,valid} from '../apps/api/src/tokens.ts'
const db=new PrismaClient()
async function main(){
 const tenantId='demo',id='pilot'
 const branch=await db.branch.findUnique({where:{tenantId_id:{tenantId,id}},select:{guestQrHash:true}})
 if(!branch)throw Error('Set up the demo branch first.')
 await mkdir('.local',{recursive:true,mode:0o700})
 const path='.local/location-demo-token'
 if(!branch.guestQrHash){
  try{await writeFile(path,issue(),{flag:'wx',mode:0o600})}
  catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
 }
 const token=(await readFile(path,'utf8')).trim()
 if(!valid(token)||(branch.guestQrHash&&branch.guestQrHash!==digest(token)))throw Error('An operator-issued QR is already active; it was not replaced.')
 if(!branch.guestQrHash){
  const r=await db.branch.updateMany({where:{tenantId,id,guestQrHash:null},data:{guestQrHash:digest(token)}})
  if(!r.count)throw Error('The branch QR was set up by another operator.')
 }
 const url=new URL('/menu',process.env.WEB_ORIGIN||'http://127.0.0.1:4310')
 url.hash='location='+token
 await QRCode.toFile('.local/location-demo-qr.png',url.href)
 await writeFile('.local/location-demo-url',url.href,{mode:0o600})
 console.log('Demo location QR is ready. Enter table 1.')
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect())
