const oracledb = require('oracledb');

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.autoCommit = false;

let pool;

const initPool = async () => {
  pool = await oracledb.createPool({
    user:             process.env.ORACLE_USER,
    password:         process.env.ORACLE_PASSWORD,
    connectString:    process.env.ORACLE_CONNECT_STRING,
    poolMin:          2,
    poolMax:          10,
    poolIncrement:    1,
    poolTimeout:      60,
  });
  console.log('Oracle connection pool created');
};

const getConnection = async () => {
  if (!pool) throw new Error('Pool not initialized');
  return pool.getConnection();
};

// Helper: execute a stored procedure and return out-params
const execProc = async (conn, sql, binds) => {
  const result = await conn.execute(sql, binds);
  return result.outBinds;
};

// Helper: open a ref cursor and fetch all rows
const fetchCursor = async (conn, sql, binds) => {
  const result = await conn.execute(sql, binds);
  const cursor = result.outBinds.p_cursor;
  const rows   = await cursor.getRows();
  await cursor.close();
  return rows;
};

module.exports = { initPool, getConnection, execProc, fetchCursor };
