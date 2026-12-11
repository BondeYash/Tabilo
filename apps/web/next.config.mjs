export default {
 devIndicators:false,
 transpilePackages:['@tabilo/shared'],
 async rewrites(){return [{source:'/api/v1/staff/events',destination:'http://127.0.0.1:4100/api/v1/staff/events/'},{source:'/api/v1/:path*',destination:'http://127.0.0.1:4100/api/v1/:path*'}]},
 async headers(){return [{source:'/:path*',headers:[{key:'Referrer-Policy',value:'no-referrer'}]}]}
}
