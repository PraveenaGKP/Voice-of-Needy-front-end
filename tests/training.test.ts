import assert from 'node:assert/strict'
import {test} from 'node:test'
import {newPerson,seedLegacy} from '../src/data.ts'
import type {AttendanceMark,Batch,Store} from '../src/data.ts'
import {attendanceDraft,droppedOutAt,rosterFor,saveAttendance} from '../src/training.ts'
import {candidateNumber,migrateCandidateLifecycle,nextCandidateId,nextRegistrationId,registrationValue,waitingForEnrollment} from '../src/registration.ts'
import {attendance} from '../src/metrics.ts'

const batch:Batch={id:'BT-2611-2',centre:'Hesaraghatta',project:'Project Udaan',start:'2026-11-01',end:'2026-12-30',seats:20,sessions:[],events:[]}
const fixture=():Store=>({people:['C-1','C-2','C-3'].map((id,i)=>({...newPerson(id,'2026-10-01'),key:'K'+i,batch:batch.id,centre:batch.centre,enrolled:batch.start})),batches:[batch],employers:[],placementAttempts:[],threshold:12})
const p:AttendanceMark={status:'P'}
const a:AttendanceMark={status:'A'}
const d:AttendanceMark={status:'D',reason:'Travel constraints'}
const save=(store:Store,day:number|null,date:string,marks:Record<string,AttendanceMark>)=>saveAttendance(store,batch.id,{day,date,marks},'2026-12-31')

test('Batch attendance validates all marks, carries dropout, records re-entry and replaces a saved day',()=>{
  const store=fixture()
  assert.throws(()=>save(store,1,'2026-11-01',{K0:p,K1:a}),/each candidate/)
  assert.throws(()=>save(store,1,'2026-11-01',{K0:p,K1:a,K2:{status:'D'}}),/reason/)
  assert.throws(()=>save(store,1,'2026-11-01',{K0:p,K1:a,K2:{status:'D',reason:'Other'}}),/reason/)
  let next=save(store,1,'2026-11-01',{K0:p,K1:a,K2:d})
  const draft=attendanceDraft(next.batches[0],2,rosterFor(next,batch.id))
  assert.deepEqual(draft.marks.K2,{...d,inherited:true})
  next=save(next,2,'2026-11-02',{K0:p,K1:a,K2:draft.marks.K2})
  assert.equal(attendance(next.people[2],'2026-11-02'),null)
  assert.throws(()=>save(next,3,'2026-11-03',{K0:p,K1:a,K2:p}),/re-entry/)
  next=save(next,3,'2026-11-03',{K0:p,K1:a,K2:{...p,reentry:true}})
  assert.equal(droppedOutAt(next.people[2],'2026-11-02'),true)
  assert.equal(droppedOutAt(next.people[2],'2026-11-03'),false)
  assert.deepEqual(next.people[2].trainingMovements?.map(move=>move.kind),['dropout','reentry'])
  next=save(next,1,'2026-11-01',{K0:p,K1:a,K2:p})
  assert.equal(next.batches[0].attendanceSheets?.length,3)
  assert.deepEqual(next.people[2].trainingMovements,[])
  assert.equal(attendanceDraft(next.batches[0],2,rosterFor(next,batch.id)).marks.K2,undefined)
})

test('Holiday leaves percentages unchanged, rejects collisions and Day 45 completes non-dropouts',()=>{
  let next=save(fixture(),1,'2026-11-01',{K0:p,K1:a,K2:p})
  const before=next.people.map(person=>attendance(person,'2026-12-31'))
  next=save(next,null,'2026-11-02',{})
  assert.deepEqual(next.people.map(person=>attendance(person,'2026-12-31')),before)
  assert.throws(()=>save(next,null,'2026-11-01',{}),/same date/)
  assert.throws(()=>save(next,2,'2026-11-02',{K0:p,K1:a,K2:p}),/same date/)
  next=save(next,45,'2026-12-15',{K0:p,K1:a,K2:d})
  assert.deepEqual(next.people.map(person=>person.trained),['2026-12-15','2026-12-15',''])
  next=save(next,45,'2026-12-15',{K0:d,K1:a,K2:p})
  assert.deepEqual(next.people.map(person=>person.trained),['','2026-12-15','2026-12-15'])
})

test('Demo migration preserves record links and assigns stable stage-specific IDs',()=>{
  const before=seedLegacy()
  const {store,exceptions,ledger}=migrateCandidateLifecycle(before)
  const registrations=store.people.map(registrationValue).filter(id=>/^202[456]-[A-Z]{3}-\d{4}$/.test(id))
  const candidates=store.people.map(candidateNumber).filter(Boolean)
  assert.equal(exceptions.length,18)
  assert.equal(registrations.length,865)
  assert.equal(candidates.length,865)
  assert.equal(new Set(registrations).size,registrations.length)
  assert.equal(new Set(candidates).size,candidates.length)
  assert.deepEqual(store.people.map(p=>p.key),before.people.map(p=>p.key))
  assert.deepEqual(store.people.map(p=>[p.assessments,p.followups,p.attendance]),before.people.map(p=>[p.assessments,p.followups,p.attendance]))
  assert.deepEqual(store.placementAttempts.map(p=>p.candidateKey),before.placementAttempts.map(p=>p.candidateKey))
  assert.equal(store.batches,before.batches)
  for(const person of before.people.filter(p=>exceptions.includes(p.candidateId)))assert.equal(store.people.find(p=>p.key===person.key),person)
  const again=migrateCandidateLifecycle(store,ledger)
  assert.deepEqual(again.store.people.map(p=>[registrationValue(p),candidateNumber(p)]),store.people.map(p=>[registrationValue(p),candidateNumber(p)]))
})

test('Registration increments across names by year and candidate IDs increment within a batch',()=>{
  assert.equal(nextRegistrationId([],'ಆಶಾ','2026-11-01'),'2026-XXX-0001')
  assert.equal(nextRegistrationId([],'Éli','2026-11-01',['2026-ABC-0001']),'2026-LIX-0002')
  assert.equal(nextRegistrationId([],'Ab','2027-01-01',['2026-ABC-0001']),'2027-ABX-0001')
  assert.equal(nextCandidateId([],batch,'2026-11-01'),'2026-HES-2611-2-001')
  assert.equal(nextCandidateId([],batch,'2027-01-01',['2026-HES-2611-2-001']),'2027-HES-2611-2-002')
})

test('A legacy registration with no allocation or training history becomes eligible for enrolment',()=>{
  const person={...newPerson('C-1','2026-10-01'),name:'Sita Demo',registered:'2026-10-12',enrolled:'2026-10-12'}
  const {store,exceptions}=migrateCandidateLifecycle({...fixture(),people:[person]})
  const [migrated]=store.people
  assert.equal(registrationValue(migrated),'2026-SIT-0001')
  assert.equal(candidateNumber(migrated),'')
  assert.equal(migrated.enrolled,'')
  assert.equal(waitingForEnrollment(migrated),true)
  assert.deepEqual(exceptions,[])
})
