const api = 'http://127.0.0.1:' + (process.env.API_PORT || '4100')
export default (phase) => ({
 distDir:phase === 'phase-development-server' ? '.next' : '.next-build',
 devIndicators:false,
 transpilePackages:['@tabilo/shared'],
 async rewrites(){return [{source:'/api/v1/staff/events',destination:api+'/api/v1/staff/events/'},{source:'/api/v1/:path*',destination:api+'/api/v1/:path*'}]},
 async headers(){return [{source:'/:path*',headers:[{key:'Referrer-Policy',value:'no-referrer'}]}]}
})
