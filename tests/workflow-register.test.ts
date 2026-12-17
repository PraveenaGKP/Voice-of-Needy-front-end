import assert from 'node:assert/strict'
import {test} from 'node:test'
import {AS_OF,current,seed} from '../src/data.ts'
import {applyWorkflowForm} from '../src/workflow-operations.ts'
import {registerEntry} from '../src/workflow-register.ts'
import type {WorkflowChange} from '../src/workflow-register.ts'

test('Register edits update the matching daily entry and older register edits keep their original date',()=>{
  const base:WorkflowChange={store:seed(),record:{kind:'employer',id:'EMP-example'},name:'Fictional employer',publicId:'EMP-example',summary:['Dharwad'],changed:[],editing:false}
  const now=new Date('2026-12-15T19:45:00Z')
  const added=registerEntry(base,undefined,undefined,now)
  assert.equal(added.day,'2026-12-16')
  assert.equal(added.by,'Praveena (demo)')
  const update={...base,changed:['Location'],editing:true}
  const sameDay=registerEntry(update,added,undefined,now)
  assert.equal(sameDay.id,added.id)
  assert.deepEqual(sameDay.details,['Location'])
  const later=new Date('2026-12-16T19:45:00Z')
  const enteredLater=registerEntry(update,undefined,undefined,later)
  assert.equal(enteredLater.type,'Employer edited')
  assert.notEqual(enteredLater.id,added.id)
  const editedFromOldRegister=registerEntry(update,enteredLater,added,later)
  assert.equal(editedFromOldRegister.id,added.id)
  assert.equal(editedFromOldRegister.at,added.at)
  assert.equal(editedFromOldRegister.edited?.at,later.toISOString())
})

test('A placement edit keeps its ID and does not consume a second vacancy seat',()=>{
  const store=seed(), person=store.people.find(item=>!item.joining)!
  const employer=store.employers.find(item=>item.active&&item.vacancies.some(vacancy=>current(vacancy)))!
  const vacancy=employer.vacancies.find(item=>current(item))!
  const values={record:person.key,placementEmployer:employer.id,placementVacancy:vacancy.id,placementOutcome:'Placed',
    date:AS_OF,role:vacancy.role,nextStep:'Onboarding',income:'11000',rejectionReason:''}
  const add=applyWorkflowForm(store,'placement',values)
  const capacity=(working:typeof store)=>working.employers.find(item=>item.id===employer.id)?.vacancies.find(item=>item.id===vacancy.id)?.seats
  assert.equal(capacity(add.store),vacancy.seats-1)
  const edit=applyWorkflowForm(add.store,'placement',{...values,nextStep:'Updated onboarding'},add.record,add.saved)
  assert.equal(capacity(edit.store),vacancy.seats-1)
  assert.equal(edit.store.placementAttempts.filter(item=>item.id===add.record.id).length,1)
  const correct=applyWorkflowForm(edit.store,'placement',{...values,placementOutcome:'Selected'},add.record,edit.saved)
  assert.equal(capacity(correct.store),vacancy.seats)
  assert.equal(correct.store.people.find(item=>item.key===person.key)?.joining,'')
})
