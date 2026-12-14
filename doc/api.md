#### 配置选项

| 选项 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `name` | string | `'shorten'` | 挂载到 `fastify[name]` 的命名空间名 |
| `headerName` | string | `'x-user-code'` | `authenticate.code` 读取的 Header 名 |
| `maxAttempts` | number | `10` | 生成唯一短码的最大尝试次数 |
| `length` | number | `6` | 生成的短码长度 |
| `dbTableNamePrefix` | string | `'t_shorten_'` | 数据库表名前缀 |
| `enableHttp` | boolean | `false` | 是否注册 HTTP 路由；嵌入仅用 `services.sign/decode` 时保持 `false` |
| `prefix` | string | `'/s'` | `enableHttp: true` 时的路由前缀 |

#### 命名空间注册
本插件通过 `@kne/fastify-namespace` 自动注册到 `options.name`（默认 `shorten`）命名空间下，可通过 `fastify.shorten.services` 访问。

#### 自定义配置示例
```javascript
// 仅 services（默认，适合嵌入 / 业务自挂路由）
fastify.register(require('@kne/fastify-shorten'), {
  name: 'interviewCode',
  enableHttp: false
});

// 开启内置重定向 HTTP
fastify.register(require('@kne/fastify-shorten'), {
  enableHttp: true,
  prefix: '/s',
  length: 8
});
```

#### HTTP（仅 `enableHttp: true`）

##### `GET {prefix}/:shorten`

- 目标为 `http(s)://` URL 时 `302` 重定向
- 否则返回 `{ target }`
