const oracledb = require('oracledb');

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.autoCommit = false;
oracledb.fetchAsString = [oracledb.CLOB];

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
  const cursor = result.outBinds.p_cursor || result.outBinds.cur;
  if (!cursor) return [];
  try {
    return await cursor.getRows();
  } finally {
    await cursor.close();
  }
};

// Helper: execute multi-step work inside an atomic Oracle transaction
const withTransaction = async (work) => {
  const conn = await getConnection();
  try {
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (rbErr) {
      console.error('Oracle rollback error:', rbErr);
    }
    throw err;
  } finally {
    await conn.close();
  }
};

module.exports = { initPool, getConnection, execProc, fetchCursor, withTransaction };
