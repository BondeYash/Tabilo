import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {PrismaClient} from '@prisma/client'
import {parse} from 'csv-parse/sync'
import QRCode from 'qrcode'
import {digest,issue,valid} from '../apps/api/src/tokens.ts'
async function seed(){
 const db=new PrismaClient()
 const tenantId='demo', branchId='pilot',label='Demo table 1'
 try {
  await mkdir('.local',{recursive:true,mode:0o700})
  try {await writeFile('.local/table-token',issue(),{flag:'wx',mode:0o600})} catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST') throw e}
  const token=await readFile('.local/table-token','utf8')
  if(!valid(token)) throw Error('Invalid local demo token')
  const rows:Record<string,string>[]=parse(await readFile('data/menu-audit.csv'),{columns:true,skip_empty_lines:true})
  if(rows.length!==38 || rows.filter(r=>r.variant_or_price_note==='As Per Size').length!==2) throw Error('Unexpected audit counts')
  await db.$transaction(async tx=>{
   await tx.tenant.upsert({where:{id:tenantId},create:{id:tenantId,name:'Demo restaurant'},update:{}})
   await tx.branch.upsert({where:{tenantId_id:{tenantId,id:branchId}},create:{tenantId,id:branchId},update:{}})
   await tx.diningTable.upsert({where:{tenantId_branchId_label:{tenantId,branchId,label}},create:{tenantId,branchId,label,number:1,qrHash:digest(token)},update:{qrHash:digest(token)}})
   for(const row of rows){
    const sourceRow=Number(row.index), quote=row.variant_or_price_note==='As Per Size'
    if(!quote && !/^\d+(\.0+)?$/.test(row.price_inr)) throw Error('Invalid fixed price')
    const data={category:row.category,english:row.name_en,gujarati:row.name_gu_draft,serving:row.serving_as_printed_normalized,reviewNote:row.review_note,variantNote:row.variant_or_price_note,pricePaise:quote?null:Math.round(Number(row.price_inr)*100)}
    await tx.menuItem.upsert({where:{tenantId_sourceRow:{tenantId,sourceRow}},create:{tenantId,sourceRow,...data},update:data})
   }
  })
  const url=new URL('/menu',process.env.WEB_ORIGIN || 'http://127.0.0.1:4310')
  url.hash=token
  await QRCode.toFile('.local/demo-table.png',url.href)
  await writeFile('.local/demo-url',url.href,{mode:0o600})
 }finally{await db.$disconnect()}
}
seed().catch(e=>{console.error(e.message);process.exitCode=1})
