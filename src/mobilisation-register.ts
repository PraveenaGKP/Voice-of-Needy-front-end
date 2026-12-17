import {ACTIONS} from './actions.ts'
import {AS_OF, CONTACT_OUTCOMES, id} from './data.ts'
import type {Participant,Store} from './data.ts'

export const DEMO_USER='Praveena (demo)'
const storageKey='vnf-ids-mobilisation-register-v1'
export const mobilisationAction=ACTIONS.Mobilisation.find(action=>action.title==='Add candidate')!
export const importAction=ACTIONS.Mobilisation.find(action=>action.title==='Upload target list')!
export const registrationAction=ACTIONS.Mobilisation.find(action=>action.title==='Register candidate')!
const contactAction=ACTIONS.Mobilisation.find(action=>action.title==='Record contact response')!

export type EntryType='Mobilisation'|'Registration'
type Stamp={at:string;by:string}
export type AuditEntry={entered?:Stamp;edited?:Stamp}
export type OutreachFollowup={id:string;date:string;response:string;next:string;note:string}
const outreachDetails=(p:Participant)=>({
  name:p.name,phone:p.phone,contacted:p.contacted,education:p.education,district:p.district,centre:p.centre,
  batch:p.batch,gender:p.gender,disability:p.disability,source:p.source,mobiliser:p.mobiliser,duplicate:p.duplicate,
})
export type OutreachDetails=ReturnType<typeof outreachDetails>
type CandidateChanges={
  patch:Partial<Participant>
  created?:Participant
  mobilisation?:AuditEntry
  registration?:AuditEntry
  outreach?:OutreachDetails
  followups?:OutreachFollowup[]
}
export type RegisterState=Record<string,CandidateChanges>
export type Command={
  kind:'add'|'import'|'register'|'edit-registration'|'edit-mobilisation'
  values:Record<string,string>
  eligible?:readonly string[]
}

export function readRegister():RegisterState{
  return JSON.parse(localStorage.getItem(storageKey)??'{}')
}

export function applyRegister(store:Store,register:RegisterState):Store{
  if(!Object.keys(register).length)return store
  const people=store.people.map(p=>{
    const changes=register[p.key]
    return changes?{...p,...changes.patch}:p
  })
  const keys=new Set(people.map(p=>p.key))
  for(const [key,change] of Object.entries(register)){
    if(change.created&&!keys.has(key))people.push({...change.created,...change.patch})
  }
  return {...store,people}
}

export function indiaDate(date=new Date()){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)
}
export function indiaTime(iso:string,language:'en'|'kn'){
  return new Intl.DateTimeFormat(language==='kn'?'kn-IN':'en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso))
}

function requireDate(date:string,min?:string,max=AS_OF){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||date>max||min&&date<min){
    throw Error('Check the assigned date and follow-up dates.')
  }
}

export function previousFollowups(candidate:Participant,change?:CandidateChanges){
  const saved=change?.followups??[]
  const earlier=candidate.events.filter(event=>['Record contact response','Schedule outreach follow-up','Add candidate note'].includes(event.label))
    .map(event=>({id:event.id,date:event.date,response:'',next:'',note:event.note??''}))
  return [...saved].reverse().concat(earlier).sort((a,b)=>b.date.localeCompare(a.date))
}

export function reviseRegister(current:Store,state:RegisterState,command:Command,now=new Date(),legacy:Record<string,string>={}){
  const {kind,values}=command
  const stamp={at:now.toISOString(),by:DEMO_USER}
  const register={...state}
  if(kind==='add'||kind==='import'){
    if(kind==='add')requireDate(values.date)
    const action=kind==='add'?mobilisationAction:importAction
    const next=action.apply(current,values)
    for(const person of next.people.slice(current.people.length)){
      register[person.key]={patch:{},created:person,mobilisation:{entered:stamp}}
    }
    return {store:next,register}
  }

  const candidate=current.people.find(p=>p.key===values.record)
  if(!candidate)throw Error('Choose an available record before saving.')
  const previous=state[candidate.key]??{patch:{}}
  let updated:Participant
  let change:CandidateChanges
  if(kind==='register'||kind==='edit-registration'){
    if(kind==='register'&&(candidate.registered||!command.eligible?.includes(candidate.key)))throw Error('Choose a mobilised candidate from table 2.10.')
    if(kind==='edit-registration'&&!candidate.registered)throw Error('Choose an available record before saving.')
    const keepingRecordedDate=kind==='edit-registration'&&values.date===candidate.registered
    requireDate(values.date,keepingRecordedDate?undefined:candidate.contacted)
    const registrationStore=keepingRecordedDate&&candidate.contacted>values.date
      ? {...current,people:current.people.map(p=>p.key===candidate.key?{...p,contacted:values.date}:p)}
      : current
    const next=registrationAction.apply(registrationStore,{...values,savedRegistrationId:legacy[candidate.key]??'',reservedRegistrationIds:JSON.stringify(Object.values(legacy))})
    updated={...next.people.find(p=>p.key===candidate.key)!,contacted:candidate.contacted}
    change={...previous,outreach:previous.outreach??outreachDetails(candidate),registration:kind==='register'?{entered:stamp}:{...previous.registration,edited:stamp}}
  }else{
    requireDate(values.date,undefined,candidate.registered&&candidate.registered<AS_OF&&values.date!==candidate.contacted?candidate.registered:AS_OF)
    const batch=current.batches.find(item=>item.id===values.batch&&item.centre===values.centre)
    if(values.batch&&!batch)throw Error('Choose a batch in the selected centre.')
    const details={...(previous.outreach??outreachDetails(candidate)),contacted:values.date,education:values.education,district:values.district,
      centre:values.centre,batch:values.batch,gender:values.gender,disability:values.disability,source:values.source,mobiliser:values.mobiliser,duplicate:values.duplicate==='Yes'}
    const checks={...candidate.checks}
    if(values.documents==='Verified')checks['Documents verified'] ||= AS_OF
    else delete checks['Documents verified']
    const {name,phone,centre,batch:batchId,education,district,gender,disability,...shared}=details
    updated={...candidate,...shared,checks,...(!candidate.registered?{centre,batch:batchId,education,district,gender,disability,project:batch?.project??(centre===candidate.centre?candidate.project:'')}:{}),quality:values.documents==='Verified'?'Verified':candidate.quality==='Missing data'?'Missing data':'Partially verified'}
    let followups=previous.followups
    if(values.contactOutcome||values.contactDate||values.next||values.note){
      if(!CONTACT_OUTCOMES.some(outcome=>outcome===values.contactOutcome))throw Error('Choose a contact response and date for the follow-up.')
      requireDate(values.contactDate,values.date)
      if(values.next)requireDate(values.next,values.contactDate,'9999-12-31')
      const next=contactAction.apply({...current,people:[updated]},{...values,date:values.contactDate})
      const response=next.people[0]
      updated={...response,events:updated.events,...(candidate.registered?{outcome:candidate.outcome,eligibility:candidate.eligibility,nonjoin:candidate.nonjoin}:{})}
      followups=[...followups??[],{id:id('OUT'),date:values.contactDate,response:values.contactOutcome,next:values.next,note:values.note}]
    }
    change={...previous,outreach:details,followups,mobilisation:{...previous.mobilisation,edited:stamp}}
  }
  const patch={...previous.patch}
  for(const key of Object.keys(updated) as (keyof Participant)[]){
    if(updated[key]!==candidate[key])Object.assign(patch,{[key]:updated[key]})
  }
  register[candidate.key]={...change,patch}
  return {store:{...current,people:current.people.map(p=>p.key===candidate.key?updated:p)},register}
}

export async function saveRegister(store:Store,visible:RegisterState,command:Command){
  if(!navigator.locks)throw Error('This browser cannot safely save candidate records.')
  return navigator.locks.request('vnf-ids-registration-numbers',()=>{
    const raw=localStorage.getItem(storageKey)
    const latest:RegisterState=raw?JSON.parse(raw):{}
    const legacy=JSON.parse(localStorage.getItem('vnf-ids-registration-numbers')??'{}')
    const current=JSON.stringify(latest)===JSON.stringify(visible)?store:applyRegister(store,latest)
    const next=reviseRegister(current,latest,command,new Date(),legacy)
    localStorage.setItem(storageKey,JSON.stringify(next.register))
    return next
  })
}
