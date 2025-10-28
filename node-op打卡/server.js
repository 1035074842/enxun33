const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 数据文件路径 - 使用云函数的临时目录
const DATA_DIR = '/tmp/data';
const DATA_FILE = path.join(DATA_DIR, 'records.json');

// 确保数据目录存在
function ensureDataDir() {
    try {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true });
            console.log('数据目录创建成功:', DATA_DIR);
        }
        
        if (!fs.existsSync(DATA_FILE)) {
            fs.writeFileSync(DATA_FILE, JSON.stringify([]));
            console.log('数据文件初始化成功:', DATA_FILE);
        }
    } catch (error) {
        console.error('初始化数据目录失败:', error);
    }
}

// 读取数据
function readData() {
    try {
        ensureDataDir();
        if (!fs.existsSync(DATA_FILE)) {
            return [];
        }
        const data = fs.readFileSync(DATA_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        console.error('读取数据失败:', error);
        return [];
    }
}

// 写入数据
function writeData(data) {
    try {
        ensureDataDir();
        fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
        return true;
    } catch (error) {
        console.error('写入数据失败:', error);
        return false;
    }
}

// API路由

// 健康检查接口
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        service: '战术小队打卡系统',
        version: '1.0.0'
    });
});

// 打卡接口
app.post('/api/checkin', (req, res) => {
    const { gameName, map, date, time } = req.body;
    
    if (!gameName || !map || !date || !time) {
        return res.json({ success: false, msg: '缺少必要参数' });
    }
    
    const records = readData();
    
    // 检查今天是否已经打卡
    const todayCheckin = records.find(record => 
        record.gameName === gameName && record.date === date
    );
    
    if (todayCheckin) {
        return res.json({ success: false, msg: '今天已经打卡过了！' });
    }
    
    // 添加新记录
    const newRecord = {
        id: Date.now().toString(),
        gameName,
        map,
        date,
        time,
        timestamp: new Date().toISOString()
    };
    
    records.push(newRecord);
    
    if (writeData(records)) {
        res.json({ success: true, msg: '打卡成功！', data: newRecord });
    } else {
        res.json({ success: false, msg: '打卡失败，请重试' });
    }
});

// 获取所有记录
app.get('/api/records', (req, res) => {
    const records = readData();
    res.json({ success: true, data: records });
});

// 统计接口
app.get('/api/stats', (req, res) => {
    const records = readData();
    
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split('T')[0];
    
    const recentRecords = records.filter(record => record.date >= thirtyDaysAgoStr);
    
    const memberStats = {};
    recentRecords.forEach(record => {
        memberStats[record.gameName] = (memberStats[record.gameName] || 0) + 1;
    });
    
    res.json({ 
        success: true, 
        data: {
            memberStats,
            totalRecords: recentRecords.length,
            period: `${thirtyDaysAgoStr} 至 ${new Date().toISOString().split('T')[0]}`
        }
    });
});

// 根路径
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 通配路由
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 云函数入口
exports.main = async (event) => {
    return new Promise((resolve, reject) => {
        // 模拟 Express 的 req/res 对象
        const req = {
            method: event.httpMethod,
            path: event.path,
            headers: event.headers,
            query: event.queryStringParameters || {},
            body: event.body ? JSON.parse(event.body) : {}
        };
        
        const res = {
            statusCode: 200,
            headers: {'Content-Type': 'application/json'},
            body: '',
            
            json: function(data) {
                this.body = JSON.stringify(data);
                resolve({
                    statusCode: this.statusCode,
                    headers: this.headers,
                    body: this.body
                });
            },
            
            send: function(data) {
                if (typeof data === 'object') {
                    this.body = JSON.stringify(data);
                } else {
                    this.body = data;
                }
                resolve({
                    statusCode: this.statusCode,
                    headers: this.headers,
                    body: this.body
                });
            },
            
            sendFile: function(filePath) {
                // 简化处理，返回重定向到静态文件
                resolve({
                    statusCode: 200,
                    headers: {'Content-Type': 'text/html'},
                    body: `<!DOCTYPE html><html><body><script>window.location.href = "/index.html"</script></body></html>`
                });
            }
        };
        
        // 处理请求
        try {
            app.handle(req, res, (err) => {
                if (err) {
                    reject(err);
                }
            });
        } catch (error) {
            reject(error);
        }
    });
};

// 本地开发
if (require.main === module) {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`本地服务器运行在端口 ${PORT}`);
    });
}