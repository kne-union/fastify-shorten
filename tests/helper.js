const Fastify = require('fastify');
const fp = require('fastify-plugin');

module.exports = async function createTestApp(shortenOptions = {}) {
  const app = Fastify({ logger: false });

  app.register(require('@kne/fastify-sequelize'), {
    db: {
      dialect: 'sqlite',
      storage: ':memory:'
    },
    modelsGlobOptions: { syncOptions: {} }
  });

  app.register(
    fp(async fastify => {
      await fastify.register(require('../index'), shortenOptions);
    })
  );

  app.register(
    fp(async fastify => {
      await fastify.sequelize.sync();
    })
  );

  await app.ready();

  const name = shortenOptions.name || 'shorten';

  return {
    app,
    name,
    services: app[name].services,
    authenticate: app[name].authenticate,
    async close() {
      await app.close();
    }
  };
};
