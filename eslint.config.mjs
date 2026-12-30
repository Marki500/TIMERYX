import next from 'eslint-config-next/core-web-vitals'
import typescript from 'eslint-config-next/typescript'

export default [...next, ...typescript, {
    rules: {
        '@typescript-eslint/no-unused-vars': 'warn',
        '@typescript-eslint/no-explicit-any': 'warn',
    },
}]
