import postgres from 'postgres';

export type Sql = postgres.Sql;
/** Conexão ou transação: as funções que escrevem aceitam as duas. */
export type Tx = postgres.Sql | postgres.TransactionSql;

export function createDb(url: string): Sql {
  return postgres(url, {
    max: 10,
    idle_timeout: 30,
    // Datas como objeto Date e números grandes como string não são necessários aqui.
    transform: { undefined: null },
    onnotice: () => undefined,
  });
}
