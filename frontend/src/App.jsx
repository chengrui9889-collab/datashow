import { Layout, Menu } from 'antd'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import DataManage from './pages/DataManage'
import PeopleManage from './pages/PeopleManage'
import GroupManage from './pages/GroupManage'
import './styles/theme.css'

const { Header, Content } = Layout

function Shell() {
  return (
    <Layout style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <Header style={{ background: 'var(--bg-dark)', display: 'flex', alignItems: 'center' }}>
        <div style={{ color: '#fff', fontSize: 18, fontWeight: 600, marginRight: 24 }}>数据展示大屏</div>
        <Menu theme="dark" mode="horizontal" defaultSelectedKeys={['dashboard']} style={{ background: 'transparent' }}>
          <Menu.Item key="dashboard"><Link to="/">大屏</Link></Menu.Item>
          <Menu.Item key="data"><Link to="/data">作业数据</Link></Menu.Item>
          <Menu.Item key="people"><Link to="/people">人员管理</Link></Menu.Item>
          <Menu.Item key="groups"><Link to="/groups">小组管理</Link></Menu.Item>
        </Menu>
      </Header>
      <Content style={{ padding: 16 }}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/data" element={<DataManage />} />
          <Route path="/people" element={<PeopleManage />} />
          <Route path="/groups" element={<GroupManage />} />
        </Routes>
      </Content>
    </Layout>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  )
}
