import assert from 'node:assert/strict'
import {test} from 'node:test'
import {newPerson} from '../src/data.ts'
import type {Store} from '../src/data.ts'
import {FieldError,checkRegistrationCandidate,indiaDate,readyForRegistration,registrationReadiness,registrationVisit} from '../src/mobilisation-rules.ts'
import {reviseRegister} from '../src/mobilisation-register.ts'

const now=new Date('2026-12-16T19:00:00Z')
const today=indiaDate(now)
const person={...newPerson('C-1',today),name:'Demo Candidate',phone:'9000000001'}
const store:Store={people:[person],batches:[],employers:[],placementAttempts:[],threshold:12}
const input={record:person.key,date:today,documents:'Pending',contactOutcome:registrationVisit,contactDate:today}
const field=(key:string)=>(error:unknown)=>error instanceof FieldError&&error.field===key

test('Readiness tracks the latest exact response and document verification',()=>{
  const record=(current:Store,state:Parameters<typeof reviseRegister>[1],values:Record<string,string>)=>
    reviseRegister(current,state,{kind:'edit-mobilisation',values},now)
  const visited=record(store,{},input)
  assert.equal(readyForRegistration(visited.store.people[0]),false)
  assert.equal(registrationReadiness(visited.store.people[0]),'Pending: documents not verified')
  const ready=record(visited.store,visited.register,{...input,documents:'Verified',contactOutcome:'',contactDate:''})
  assert.equal(ready.store.people[0].checks['Documents verified'],today)
  assert.equal(ready.readyName,person.name)
  const declined=record(ready.store,ready.register,{...input,documents:'Verified',contactOutcome:'Not interested'})
  assert.equal(readyForRegistration(declined.store.people[0]),false)
  assert.throws(()=>checkRegistrationCandidate(declined.store.people[0]),field('record'))
})

test('Invalid dates name the relevant field and India-time boundary',()=>{
  assert.equal(today,'2026-12-17')
  const record=(values:Record<string,string>)=>reviseRegister(store,{},{kind:'edit-mobilisation',values:{...input,...values}},now)
  assert.throws(()=>record({date:'2026-12-18'}),field('date'))
  assert.throws(()=>record({contactDate:'2026-12-16'}),error=>error instanceof FieldError&&error.field==='contactDate'&&error.dates.limit===today)
  assert.throws(()=>record({contactDate:'2026-12-18'}),field('contactDate'))
  assert.throws(()=>record({next:'2026-12-16'}),field('next'))
  assert.throws(()=>record({contactOutcome:'Call back later'}),field('next'))
  assert.doesNotThrow(()=>record({contactOutcome:'Not interested'}))
  assert.doesNotThrow(()=>record({contactOutcome:'Call back later',next:'2026-12-20'}))
})
