export default { server: { proxy: { '/api': 'http://127.0.0.1:8787', '/assets': 'http://127.0.0.1:8787' } }, build: { assetsDir: 'static' } }
