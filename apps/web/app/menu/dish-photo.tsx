import Image from 'next/image'
import {useState} from 'react'
import type {MenuItem} from '@tabilo/shared'

// The audit row is stable even when two printed Gujarati names are identical.
const samples:Record<number,string>={
 0:'manchow',1:'paya',2:'popcorn',3:'lollipop',4:'friedleg',
 5:'tikka',6:'tikka',7:'tikka',8:'tikka',9:'tikka',10:'tikka',11:'tikka',
 12:'leg',13:'leg',15:'chicken',16:'butter',17:'chicken',18:'chicken',19:'chicken',
 20:'mutton',27:'biryani',28:'biryani',29:'prawnrice',30:'prawn',32:'pomfret',
 35:'roti',36:'rotla',37:'puri'
}
export function DishPhoto({item,photos,showSamples}:{item:MenuItem;photos:number[];showSamples:boolean}){
 const [failed,setFailed]=useState<string[]>([])
 const root='/images/menu/'
 const actual=root+'dishes/'+item.sourceRow+'.webp'
 const sample=showSamples&&samples[item.sourceRow]?root+'samples/'+samples[item.sourceRow]+'.webp':null
 const src=showSamples&&photos.includes(item.sourceRow)&&!failed.includes(actual)?actual:sample&&!failed.includes(sample)?sample:null
 return <div className={'dish-photo'+(!src?' no-photo':'')}>
 {src?<Image fill sizes="(max-width:350px) 94vw,(max-width:639px) 46vw,(max-width:999px) 30vw,280px" src={src} alt="" onError={()=>setFailed(prev=>[...prev,src])}/>:<span className="plate" aria-hidden="true"/>}
 {src!==actual&&<span className="photo-note">{src?'Sample photo':'Photo forthcoming'}</span>}
 </div>
}
