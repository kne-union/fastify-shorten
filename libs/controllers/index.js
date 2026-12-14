const fp = require('fastify-plugin');

module.exports = fp(async (fastify, options) => {
  const { services } = fastify[options.name];
  const prefix = options.prefix || '/s';

  fastify.get(
    `${prefix}/:shorten`,
    {
      schema: {
        tags: ['短链'],
        summary: '解析短码并重定向（或返回目标）',
        params: {
          type: 'object',
          required: ['shorten'],
          properties: {
            shorten: { type: 'string', description: '短码' }
          }
        },
        response: {
          200: {
            description: '目标不是 URL 时返回 JSON',
            type: 'object',
            properties: {
              target: { description: '解码后的目标内容' }
            },
            additionalProperties: true
          },
          302: {
            description: '目标为 http(s) URL 时重定向'
          }
        }
      }
    },
    async (request, reply) => {
      const target = await services.decode(request.params.shorten);
      if (typeof target === 'string' && /^https?:\/\//i.test(target)) {
        return reply.redirect(target);
      }
      return { target };
    }
  );
});
