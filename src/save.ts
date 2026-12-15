import {useEffect,useRef,useState} from 'react'

export function useSave(){
  const pending=useRef(false)
  const mounted=useRef(true)
  useEffect(()=>{
    mounted.current=true
    return()=>{mounted.current=false}
  },[])
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const run=async (commit:()=>void|Promise<void>)=>{
    if(pending.current)return
    pending.current=true
    setError('')
    setSaving(true)
    try{
      // Let the browser render the busy state before the in-memory write.
      await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
      if(mounted.current)await commit()
    }catch(err){
      setError(err instanceof Error?err.message:'The update could not be saved. Try again.')
    }finally{
      pending.current=false
      setSaving(false)
    }
  }
  return {saving,error,setError,run}
}
