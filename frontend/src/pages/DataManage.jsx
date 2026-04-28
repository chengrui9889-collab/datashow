import React, { useEffect, useState } from 'react'
import { Upload, Table, Button, Space, Select } from 'antd'
import api from '../api'

export default function DataManage(){
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState({})

  const [groups, setGroups] = useState([])
  const [people, setPeople] = useState([])

  const props = {
    name: 'file',
    action: '/api/upload/jobs',
    showUploadList: false,
    onChange(info){
      if(info.file.status === 'done'){
        fetchRows()
      }
    }
  }

  const fetchRows = ()=>{
    setLoading(true)
    api.get('/jobs', { params: filter }).then(res=>setRows(res.data)).finally(()=>setLoading(false))
  }

  useEffect(()=>{ 
    fetchRows()
    api.get('/groups').then(res=> setGroups(res.data))
    api.get('/people').then(res=> setPeople(res.data))
  },[])

  const columns = [
    {title:'日期', dataIndex:'date'},
    {title:'姓名', dataIndex:'name'},
    {title:'小组', dataIndex:'group_name'},
    {title:'作业项', dataIndex:'item'},
    {title:'目标量', dataIndex:'target_amount'},
    {title:'实际作业量', dataIndex:'actual_amount'},
    {title:'积分', dataIndex:'points'},
    {title:'作业时长', dataIndex:'duration'},
  ]

  return (
    <div className='panel'>
      <div style={{display:'flex', justifyContent:'space-between', marginBottom:12}}>
        <Space>
          <Upload {...props}><Button type='primary'>上传Excel/CSV</Button></Upload>
          <Button onClick={()=> api.get('/jobs/export', { responseType:'blob' }).then(res=>{
            const url = window.URL.createObjectURL(new Blob([res.data]))
            const a = document.createElement('a'); a.href = url; a.download = 'jobs_export.csv'; a.click()
          })}>导出CSV</Button>
          <Button onClick={fetchRows}>刷新</Button>
        </Space>
        <Space>
          <Select placeholder='按小组筛选' allowClear style={{width:160}} 
            options={groups.map(g=> ({label:g.name, value:g.name}))}
            onChange={(v)=>{ setFilter({...filter, group:v}); api.get('/jobs', { params:{...filter, group:v} }).then(res=>setRows(res.data)) }} />
          <Select placeholder='按人员筛选' allowClear style={{width:160}} 
            options={people.map(p=> ({label:p.name, value:p.name}))}
            onChange={(v)=>{ setFilter({...filter, name:v}); api.get('/jobs', { params:{...filter, name:v} }).then(res=>setRows(res.data)) }} />
        </Space>
      </div>
      <Table rowKey='id' columns={columns} dataSource={rows} loading={loading} pagination={{ pageSize: 10 }} />
    </div>
  )
}