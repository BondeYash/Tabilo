import ts from "typescript-eslint"
export default ts.config({ ignores: ["**/.next/**","**/next-env.d.ts"] }, ...ts.configs.recommended)
