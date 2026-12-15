import type {Batch,Participant,Store} from './data.ts'

const centreCodes:Record<string,string>={'Bengaluru North':'BLN',Hesaraghatta:'HES',Mysuru:'MYS',Hubballi:'HUB'}
export const registrationValue=(person:Participant)=>person.registration?.registrationId||(person.registered?'Batch pending':'—')

export function nextRegistrationId(people:Participant[],batch:Batch,date:string,reserved:string[]=[]){
  const code=centreCodes[batch.centre], suffix=batch.id.replace(/^BT-/,'')
  if(!code||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Choose a registration date, centre and batch.')
  const used=[...reserved,...people.flatMap(person=>person.registration?.registrationId||[])]
  const last=used.reduce((max,id)=>{
    const batchPart=id.split('-').slice(2,-1).join('-')
    return batchPart===suffix?Math.max(max,Number(id.split('-').at(-1))||0):max
  },0)
  if(last>=999)throw Error('This batch has reached its registration ID limit.')
  return `${date.slice(0,4)}-${code}-${suffix}-${String(last+1).padStart(3,'0')}`
}

export function migrateRegistrationIds(store:Store){
  const people=[...store.people]
  const ordered=people.map((person,index)=>({person,index})).sort((a,b)=>a.person.registered.localeCompare(b.person.registered)||a.person.candidateId.localeCompare(b.person.candidateId))
  for(const {person,index} of ordered){
    if(!person.registration||person.registration.registrationId)continue
    const batch=store.batches.find(batch=>batch.id===person.batch)
    if(batch)people[index]={...person,registration:{...person.registration,registrationId:nextRegistrationId(people,batch,person.registered||person.registration.date)}}
  }
  return {...store,people}
}

const ledgerKey='vnf-ids-registration-numbers'
function readLedger():Record<string,string>{
  return JSON.parse(localStorage.getItem(ledgerKey)??'{}')
}

export function previewRegistrationId(people:Participant[],batch:Batch,date:string,candidateKey:string){
  const ledger=typeof localStorage==='undefined'?{}:readLedger()
  return ledger[candidateKey]||nextRegistrationId(people,batch,date,Object.values(ledger))
}

// GitHub Pages has no shared datastore. This serializes number allocation across tabs on this origin.
export async function commitRegistration(store:Store,values:Record<string,string>,apply:(store:Store,values:Record<string,string>)=>Store){
  if(!navigator.locks)throw Error('This browser cannot safely allocate a registration ID.')
  return navigator.locks.request(ledgerKey,()=>{
    const ledger=readLedger()
    const next=apply(store,{...values,savedRegistrationId:ledger[values.record]??'',reservedRegistrationIds:JSON.stringify(Object.values(ledger))})
    const allocated=next.people.find(person=>person.key===values.record)?.registration?.registrationId
    if(allocated&&allocated!==ledger[values.record]){
      ledger[values.record]=allocated
      localStorage.setItem(ledgerKey,JSON.stringify(ledger))
    }
    return next
  })
}
