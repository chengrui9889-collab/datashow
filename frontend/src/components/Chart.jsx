import React, { useEffect, useRef } from 'react'
import * as echarts from 'echarts'

export default function Chart({ option, style }){
  const ref = useRef(null)
  useEffect(()=>{
    const el = ref.current
    const chart = echarts.init(el)
    chart.setOption(option)
    const handler = ()=> chart.resize()
    window.addEventListener('resize', handler)
    return ()=>{ window.removeEventListener('resize', handler); chart.dispose() }
  },[option])
  return <div ref={ref} style={{ height: 240, width: '100%', ...style }} />
}