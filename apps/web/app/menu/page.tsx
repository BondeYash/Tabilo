import {readdir} from 'node:fs/promises'
import path from 'node:path'
import TableMenu from './table-entry'

export const dynamic='force-dynamic'
export default async function MenuPage(){
 const dir=path.join(process.cwd(),'public/images/menu/dishes')
 const files=await readdir(dir).catch(()=>[] as string[])
 const photos=files.filter(f=>/^\d+\.webp$/.test(f)).map(f=>parseInt(f,10))
 return <TableMenu photos={photos}/>
}
