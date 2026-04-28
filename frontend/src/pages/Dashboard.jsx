import React, { useEffect, useState } from 'react'
import axios from 'axios'
import Chart from '../components/Chart'
import '../styles/theme.css'

export default function Dashboard(){
  const [data, setData] = useState(null)
  const [peopleMap, setPeopleMap] = useState({})

  useEffect(()=>{
    axios.get('/api/dashboard/summary').then(res=>setData(res.data)).catch(()=>{
      setData({
        overall:{actual:1250,target:1500,completion:83.3},
        groups:[
          {group:'Alpha组', actual:300, target:350},
          {group:'Beta组', actual:305, target:350},
          {group:'Gamma组', actual:298, target:350},
          {group:'Delta组', actual:327, target:450},
        ],
        top3:[{name:'刘芳',points:90},{name:'张伟',points:85},{name:'王琼',points:82}],
        leaderboard:[
          {name:'刘芳',points:4500},{name:'张伟',points:4250},{name:'王琼',points:4100},{name:'李娜',points:3900},
          {name:'赵敏',points:3750},{name:'孙丽',points:3600},{name:'周杰',points:3500},{name:'吴磊',points:3400},{name:'郑秀',points:3250},{name:'钱多',points:3150}
        ],
        person_progress:[
          {name:'周杰',progress:72},{name:'周杰',progress:70},{name:'吴磊',progress:68},{name:'郑秀',progress:65},{name:'钱多',progress:63}
        ]
      })
    })
    // 额外获取人员信息用于显示小组名/头像
    axios.get('/api/people').then(res=>{
      const map = {}
      res.data.forEach(p=>{ map[p.name] = { group_name: p.group_name, avatar: p.avatar } })
      setPeopleMap(map)
    }).catch(()=>{})
  },[])

  if(!data) return <div className='panel'>加载中...</div>

  const ringOptions = {
    backgroundColor: 'transparent',
    title: {text: `${data.overall.completion}%`, left:'center', top:'center', textStyle:{ color:'#e6f4ff', fontSize:28 }},
    series: [{
      type:'pie', radius:['65%','85%'], label:{show:false},
      data:[{value:data.overall.completion, name:'完成度', itemStyle:{color:'#22b6ff'}},{value:100-data.overall.completion, name:'剩余', itemStyle:{color:'#0a1928'}}]
    }]
  }

  const groupOptions = {
    backgroundColor:'transparent',
    grid:{left:'3%', right:'3%', bottom:'6%', containLabel:true},
    xAxis:{type:'category', data:data.groups.map(g=>g.group), axisLabel:{color:'#9bb4c9'}},
    yAxis:{type:'value', axisLabel:{color:'#9bb4c9'}, splitLine:{show:false}},
    legend:{data:['实际','目标'], textStyle:{color:'#9bb4c9'}},
    series:[
      {name:'实际', type:'bar', data:data.groups.map(g=>g.actual), itemStyle:{color:'#22b6ff'}},
      {name:'目标', type:'bar', data:data.groups.map(g=>g.target), itemStyle:{color:'#6cf3d5'}}
    ]
  }

  return (
    <div className='dashboard-grid'>
      {/* 顶部两块：圆环完成度 + 分组柱状图 */}
      <div className='row'>
        <div className='panel'>
          <div className='title'>整体作业统计</div>
          <div style={{display:'flex', gap:24}}>
            <div style={{width:300}}>
              <Chart option={ringOptions} style={{height:240}} />
              <div className='title'>当前完成: {data.overall.actual} / 目标: {data.overall.target}</div>
            </div>
          </div>
        </div>
        <div className='panel'>
          <div className='title'>小组作业进度</div>
          <Chart option={groupOptions} style={{height:240}} />
        </div>
      </div>

      {/* 中部四组卡片，进度条模拟截图 */}
      <div className='grid-4'>
        {data.groups.map((g,idx)=>{
          const pct = g.target? Math.min(100, Math.round(g.actual/g.target*100)) : 0
          return (
            <div className='panel' key={idx}>
              <div className='title'>{g.group}</div>
              <div style={{fontSize:12,color:'var(--muted)'}}>作业量</div>
              <div className='progress-bar'><span style={{width:`${pct}%`}}/></div>
              <div style={{marginTop:6,fontSize:12,color:'var(--muted)'}}>成员示例</div>
            </div>
          )
        })}
      </div>

      {/* 底部：TOP3 + 人员进度 + 积分排行 */}
      <div className='grid-3'>
        <div className='panel'>
          <div className='title'><span className='icon'>🏆</span>作业量 TOP 3</div>
          <div className='top3-list'>
            {data.top3.map((p,i)=> {
              const info = peopleMap[p.name] || {}
              const group = info.group_name || ''
              return (
                <div key={i} className='top3-item'>
                  <div className='rank-badge'>{i===0?'👑': i===1?'🥈':'🥉'}</div>
                  <div className='avatar'>
                    {info.avatar ? <img src={info.avatar} alt='' style={{width:'100%',height:'100%',borderRadius:'50%'}}/> : null}
                  </div>
                  <div className='info'>
                    <div className='name'>{p.name}</div>
                    <div className='group'>{group}</div>
                  </div>
                  <div className='metric'>
                    <span className='value'>{p.points}</span>
                    <span className='unit'>作业量</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className='panel'>
          <div className='title'>人员工作量及目标完成率</div>
          <div style={{maxHeight:220, overflowY:'auto'}}>
            {data.person_progress.map((p,i)=> (
              <div key={i} style={{marginBottom:8}}>
                <div style={{display:'flex', justifyContent:'space-between'}}>
                  <span>{p.name}</span><span style={{color:'var(--muted)'}}>{p.progress}%</span>
                </div>
                <div className='progress-bar'><span style={{width:`${p.progress}%`}}/></div>
              </div>
            ))}
          </div>
        </div>

        <div className='panel'>
          <div className='title'>人员积分排行</div>
          <div className='grid-2'>
            {data.leaderboard.map((p,i)=> (
              <div key={i} className='panel'>
                <div style={{display:'flex', justifyContent:'space-between'}}>
                  <span>{p.name}</span><span style={{color:'var(--primary)'}}>{p.points}</span>
                </div>
                <div style={{fontSize:12,color:'var(--muted)'}}>积分</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}