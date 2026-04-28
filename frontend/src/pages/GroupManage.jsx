import React, { useEffect, useState } from 'react'
import { Table, Button, Modal, Form, Input, Space, Upload } from 'antd'
import { UploadOutlined } from '@ant-design/icons'
import api from '../api'

export default function GroupManage(){
  const [rows, setRows] = useState([])
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm()

  const fetchRows = ()=> api.get('/groups').then(res=>setRows(res.data))
  useEffect(()=>{ fetchRows() },[])

  const onSubmit = ()=>{
    const v = form.getFieldsValue()
    api.post('/groups', v).then(()=>{ setOpen(false); form.resetFields(); fetchRows() })
  }

  const columns = [
    {title:'小组名称', dataIndex:'name'},
    {title:'头像', dataIndex:'avatar', render:(v)=> v? <img src={v} alt='' style={{width:36,height:36,borderRadius:8}}/>: '—'},
    {title:'操作', render:(_,r)=> (
      <Space>
        <Button onClick={()=> { setOpen(true); form.setFieldsValue(r) }}>编辑</Button>
        <Button danger onClick={()=> api.delete(`/groups/${r.id}`).then(fetchRows)}>删除</Button>
      </Space>
    )}
  ]

  return (
    <div className='panel'>
      <div style={{display:'flex', justifyContent:'space-between', marginBottom:12}}>
        <div className='title'>小组信息管理</div>
        <Button type='primary' onClick={()=> setOpen(true)}>新增小组</Button>
      </div>
      <Table rowKey='id' dataSource={rows} columns={columns} />
      <Modal title='新增/编辑小组' open={open} onOk={onSubmit} onCancel={()=> setOpen(false)}>
        <Form form={form} layout='vertical'>
          <Form.Item name='name' label='小组名称' rules={[{required:true}]}><Input/></Form.Item>
          <Form.Item name='avatar' label='小组头像URL'><Input/></Form.Item>
          <Upload name='file' action='/api/upload/image' showUploadList={false} onChange={(info)=>{
            if(info.file.status==='done'){
              const url = info.file.response?.url
              if(url){ form.setFieldsValue({ avatar:url }) }
            }
          }}>
            <Button icon={<UploadOutlined />}>上传小组头像</Button>
          </Upload>
        </Form>
      </Modal>
    </div>
  )
}