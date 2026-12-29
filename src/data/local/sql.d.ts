// Arquivos .sql das migrações chegam como texto (babel-plugin-inline-import).
declare module '*.sql' {
  const sql: string;
  export default sql;
}
