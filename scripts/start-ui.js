process.env.CMS_SPLIT_SERVICES = '1';
process.env.ENABLE_LOCAL_VISION_SERVICE = '0';
process.env.ENABLE_RTSP_ADAPTER = '0';
process.env.ENABLE_SIMULATED_INGESTION = '0';

require('../app');