module.exports = {
  extends: 'eslint-config-egg',
  globals: { atob: 'readonly' },
  parserOptions: {
    sourceType: 'module',
  },
  rules: {
    'jsdoc/require-example': [
        'off',
        {
          avoidExampleOnConstructors: true,
          exemptedBy: ['type']
        }
    ]
  }
};
