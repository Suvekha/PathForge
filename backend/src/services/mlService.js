/**
 * mlService.js
 * HTTP client for the separate Python Decision Tree ML service.
 *
 * Communicates with POST /predict on the Python service. All configuration
 * is environment-driven; no deployment-specific URLs are hardcoded.
 */

const http = require('http');

const PYTHON_ML_URL = process.env.PYTHON_ML_URL || 'http://localhost:5001';
const ML_REQUEST_TIMEOUT_MS = Number.isFinite(Number(process.env.ML_REQUEST_TIMEOUT_MS))
  ? Number(process.env.ML_REQUEST_TIMEOUT_MS)
  : 10000;

/**
 * Send learner progress features to the Python ML service and return the
 * parsed prediction response.
 *
 * @param {Object} features - The six model features
 * @returns {Promise<{status: number, data: Object}>}
 * @throws {Error} on connection failure or timeout
 */
const callPythonPredict = async (features) => {
  const targetUrl = new URL('/predict', PYTHON_ML_URL);
  const body = JSON.stringify(features);
  const bodyBuf = Buffer.from(body, 'utf8');

  return new Promise((resolve, reject) => {
    const req = http.request(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': bodyBuf.length,
      },
      timeout: ML_REQUEST_TIMEOUT_MS,
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch (_) {
          parsed = { raw: data };
        }
        resolve({ status: res.statusCode || 0, data: parsed });
      });
    });

    req.on('error', (err) => {
      reject(new Error(`ML service connection error: ${err.message}`));
    });

    req.on('timeout', () => {
      req.destroy(new Error('ML service request timed out'));
    });

    req.write(bodyBuf);
    req.end();
  });
};

module.exports = {
  callPythonPredict,
  PYTHON_ML_URL,
  ML_REQUEST_TIMEOUT_MS,
};
