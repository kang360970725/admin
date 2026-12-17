import { permissionView } from '@/utils/adminNavigation';
import { recordCards } from '@/utils/recordCards';
import React, { useState, useEffect } from 'react';
import { PageContainer } from '@ant-design/pro-components';
import { Card, Table, Button, Space, message, Modal, Form, Input, Tree, Tag, Typography } from 'antd';
import { getRoles, createRole, updateRole, deleteRole } from '@/services/api';
import { getPermissionTree } from '@/services/api';

const RoleManagement: React.FC = () => {
    const [roles, setRoles] = useState<any[]>([]);
    const [permissionTree, setPermissionTree] = useState<any[]>([]);
    const [modalVisible, setModalVisible] = useState(false);
    const [editingRole, setEditingRole] = useState<any>(null);
    const [selectedPermissions, setSelectedPermissions] = useState<number[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        loadData();
    }, []);

    const collectAssignablePermissionIds = (nodes: any[]): number[] => {
        const ids: number[] = [];
        const walk = (items: any[]) => {
            (items || []).forEach((item) => {
                if (!String(item?.key || '').startsWith('menu:')) {
                    ids.push(Number(item.id));
                }
                walk(item.children || []);
            });
        };
        walk(nodes);
        return ids;
    };

    const assignablePermissionIds = React.useMemo(
        () => new Set(collectAssignablePermissionIds(permissionTree)),
        [permissionTree],
    );

    const normalizeCheckedKeys = (checked: any): number[] => {
        const keys = Array.isArray(checked) ? checked : checked?.checked || [];
        return Array.from(
            new Set(
                keys
                    .map((id: any) => Number(id))
                    .filter((id: number) => Number.isFinite(id) && assignablePermissionIds.has(id)),
            ),
        );
    };

    const renderPermissionTitle = (node: any) => {
        const isMenu = String(node?.key || '').startsWith('menu:');
        return (
            <Space size={6}>
                <span>{node.displayName || node.name}</span>
                {isMenu ? <Tag color="blue">目录</Tag> : <Tag>{node.type}</Tag>}
                {!isMenu ? <Typography.Text type="secondary">{node.key}</Typography.Text> : null}
            </Space>
        );
    };

    const loadData = async () => {
        setLoading(true);
        try {
            const [rolesRes, permissionsRes] = await Promise.all([
                getRoles(),
                getPermissionTree()
            ]);
            setRoles(rolesRes);
            setPermissionTree(permissionView(permissionsRes));
        } catch (error) {
            message.error('数据加载失败');
        } finally {
            setLoading(false);
        }
    };

    const handleCreate = () => {
        setEditingRole(null);
        setSelectedPermissions([]);
        setModalVisible(true);
    };

    const handleEdit = (record: any) => {
        setEditingRole(record);
        setSelectedPermissions(
            record.permissions
                .map((p: any) => Number(p.id))
                .filter((id: number) => assignablePermissionIds.has(id)),
        );
        setModalVisible(true);
    };

    const handleSubmit = async (values: any) => {
        try {
            const previous = new Set<number>((editingRole?.permissions || [])
                .filter((p: any) => !p.key.startsWith('menu:')).map((p: any) => Number(p.id)));
            const changed = !editingRole || selectedPermissions.length !== previous.size ||
                selectedPermissions.some(id => !previous.has(id));
            if (changed && [...previous].some(id => !assignablePermissionIds.has(id))) {
                message.error('原授权中有未加载的权限，已停止保存，请检查原始权限树');
                return;
            }
            const data = {
                ...values,
                ...(changed ? {permissionIds: selectedPermissions.filter(id => assignablePermissionIds.has(id))} : {}),
            };

            if (editingRole) {
                await updateRole(editingRole.id, data);
                message.success('更新成功');
            } else {
                await createRole(data);
                message.success('创建成功');
            }
            setModalVisible(false);
            loadData();
        } catch (error: any) {
            message.error(error.response?.data?.message || '操作失败');
        }
    };

    const handleDelete = async (record: any) => {
        Modal.confirm({
            title: '确认删除',
            content: `确定要删除角色 "${record.name}" 吗？`,
            onOk: async () => {
                try {
                    await deleteRole(record.id);
                    message.success('删除成功');
                    loadData();
                } catch (error: any) {
                    message.error(error.response?.data?.message || '删除失败');
                }
            },
        });
    };

    const columns = [
        {
            title: '角色名称',
            dataIndex: 'name',
            render: (text: string) => <strong>{text}</strong>
        },
        {
            title: '描述',
            dataIndex: 'description',
            render: (text: string) => text || '-'
        },
        {
            title: '权限数量',
            dataIndex: 'permissions',
            render: (perms: any[]) => <Tag color="blue">{perms?.length || 0}</Tag>
        },
        {
            title: '用户数',
            dataIndex: ['_count', 'users'],
            render: (count: number) => <Tag>{count || 0}</Tag>
        },
        {
            title: '创建时间',
            dataIndex: 'createdAt',
            render: (date: string) => new Date(date).toLocaleString()
        },
        {
            title: '操作',
            width: 150,
            render: (_: any, record: any) => (
                <Space>
                    <Button type="link" size="small" onClick={() => handleEdit(record)}>
                        编辑
                    </Button>
                    <Button
                        type="link"
                        size="small"
                        danger
                        onClick={() => handleDelete(record)}
                        disabled={record._count?.users > 0}
                    >
                        删除
                    </Button>
                </Space>
            ),
        },
    ];

    return (
        <PageContainer>
            <Card
                title="角色管理"
                extra={
                    <Button type="primary" onClick={handleCreate}>
                        新增角色
                    </Button>
                }
            >
                <Table
                    columns={recordCards(columns)}
                    dataSource={roles}
                    rowKey="id"
                    loading={loading}
                    pagination={false}
                />
            </Card>

            <Modal
                title={editingRole ? '编辑角色' : '新增角色'}
                open={modalVisible}
                onCancel={() => setModalVisible(false)}
                footer={null}
                width={700}
                destroyOnClose
            >
                <Form
                    layout="vertical"
                    onFinish={handleSubmit}
                    initialValues={editingRole || {}}
                >
                    <Form.Item
                        name="name"
                        label="角色名称"
                        rules={[{ required: true, message: '请输入角色名称' }]}
                    >
                        <Input placeholder="请输入角色名称" />
                    </Form.Item>

                    <Form.Item
                        name="description"
                        label="角色描述"
                    >
                        <Input.TextArea
                            placeholder="请输入角色描述"
                            rows={3}
                        />
                    </Form.Item>

                    <Form.Item label="权限配置">
                        <Tree
                            checkable
                            checkStrictly
                            treeData={permissionTree}
                            checkedKeys={{ checked: selectedPermissions, halfChecked: [] }}
                            onCheck={(checked: any) => setSelectedPermissions(normalizeCheckedKeys(checked))}
                            titleRender={renderPermissionTitle}
                            showLine
                            defaultExpandAll={false}
                            fieldNames={{
                                title: 'name',
                                key: 'id',
                                children: 'children'
                            }}
                            height={300}
                            style={{ border: '1px solid #d9d9d9', padding: '16px' }}
                        />
                    </Form.Item>

                    <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
                        <Space>
                            <Button onClick={() => setModalVisible(false)}>
                                取消
                            </Button>
                            <Button type="primary" htmlType="submit">
                                {editingRole ? '更新' : '创建'}
                            </Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>
        </PageContainer>
    );
};

export default RoleManagement;
