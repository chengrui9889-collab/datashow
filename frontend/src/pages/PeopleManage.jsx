import React, { useEffect, useState } from 'react'
import { Table, Button, Modal, Form, Input, Space, Upload } from 'antd'
import { UploadOutlined } from '@ant-design/icons'
import api from '../api'

export default function PeopleManage(){
  const [rows, setRows] = useState([])
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm()

  const fetchRows = ()=> api.get('/people').then(res=>setRows(res.data))
  useEffect(()=>{ fetchRows() },[])

  const onSubmit = ()=>{
    const v = form.getFieldsValue()
    api.post('/people', v).then(()=>{ setOpen(false); form.resetFields(); fetchRows() })
  }

  const columns = [
    {title:'姓名', dataIndex:'name'},
    {title:'小组', dataIndex:'group_name'},
    {title:'头像', dataIndex:'avatar', render:(v)=> v? <img src={v} alt='' style={{width:36,height:36,borderRadius:18}}/>: '—'},
    {title:'操作', render:(_,r)=> (
      <Space>
        <Button onClick={()=> { setOpen(true); form.setFieldsValue(r) }}>编辑</Button>
        <Button danger onClick={()=> api.delete(`/people/${r.id}`).then(fetchRows)}>删除</Button>
      </Space>
    )}
  ]

  return (
    <div className='panel'>
      <div style={{display:'flex', justifyContent:'space-between', marginBottom:12}}>
        <div className='title'>人员信息管理</div>
        <Button type='primary' onClick={()=> setOpen(true)}>新增人员</Button>
      </div>
      <Table rowKey='id' dataSource={rows} columns={columns} />
      <Modal title='新增/编辑人员' open={open} onOk={onSubmit} onCancel={()=> setOpen(false)}>
        <Form form={form} layout='vertical'>
          <Form.Item name='name' label='姓名' rules={[{required:true}]}><Input/></Form.Item>
          <Form.Item name='group_name' label='小组'><Input/></Form.Item>
          <Form.Item name='avatar' label='头像URL'>
            <Input placeholder='支持外链或Base64'/>
          </Form.Item>
          <Upload name='file' action='/api/upload/image' showUploadList={false} onChange={(info)=>{
            if(info.file.status==='done'){
              const url = info.file.response?.url
              if(url){ form.setFieldsValue({ avatar:url }) }
            }
          }}>
            <Button icon={<UploadOutlined />}>上传头像</Button>
          </Upload>
        </Form>
      </Modal>
    </div>
  )
}