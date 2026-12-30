// Local test-only SMTP sink. Captures messages in memory; never forwards mail.
const net = require('node:net');
const { once } = require('node:events');
exports.decodeMockSmtpText = raw => {
    const split = raw.indexOf('\r\n\r\n'); const headers = raw.slice(0, split); const body = raw.slice(split + 4);
    if (/Content-Transfer-Encoding: base64/i.test(headers)) return Buffer.from(body.replace(/\s/g, ''), 'base64').toString('utf8');
    return body.replace(/=\r?\n/g, '').replace(/=([A-Fa-f0-9]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
};
exports.startMockAuthSmtp = async () => {
    const sockets = new Set(); const held = []; let hold = false;
    const state = { port: 0, messages: [], attempts: 0, failNext: false,
        holdMessages() { hold = true; return () => { hold = false; for (const deliver of held.splice(0)) deliver(); }; },
        async close() { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); },
    };
    const server = net.createServer(socket => {
        sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => {});
        let buffer = '', data = false, lines = [], recipients = [], login = 0;
        const reply = text => { if (!socket.destroyed) socket.write(text + '\r\n'); };
        reply('220 mock-auth.local ESMTP');
        socket.on('data', chunk => {
            buffer += chunk.toString('utf8');
            if (buffer.length > 1048576) { socket.destroy(); return; }
            let index;
            while ((index = buffer.indexOf('\r\n')) >= 0) {
                const line = buffer.slice(0, index); buffer = buffer.slice(index + 2);
                if (data) {
                    if (line !== '.') { lines.push(line.startsWith('..') ? line.slice(1) : line); continue; }
                    data = false; state.attempts++;
                    const message = { raw: lines.join('\r\n'), recipients: [...recipients] };
                    const fail = state.failNext; state.failNext = false;
                    const deliver = () => { if (fail) reply('550 simulated mail failure'); else { state.messages.push(message); reply('250 accepted by local test sink'); } };
                    if (hold) held.push(deliver); else deliver();
                    lines = []; recipients = []; continue;
                }
                if (login) { login--; reply(login ? '334 UGFzc3dvcmQ6' : '235 authenticated'); continue; }
                if (/^(EHLO|HELO) /i.test(line)) reply('250-mock-auth.local\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 1048576');
                else if (/^AUTH LOGIN/i.test(line)) { login = 2; reply('334 VXNlcm5hbWU6'); }
                else if (/^AUTH PLAIN/i.test(line)) reply('235 authenticated');
                else if (/^MAIL FROM:/i.test(line)) { recipients = []; reply('250 sender accepted'); }
                else if (/^RCPT TO:/i.test(line)) { recipients.push(line.slice(8)); reply('250 recipient accepted'); }
                else if (/^DATA$/i.test(line)) { data = true; reply('354 send message'); }
                else if (/^QUIT$/i.test(line)) { reply('221 bye'); socket.end(); }
                else if (/^(RSET|NOOP)/i.test(line)) reply('250 ok');
                else reply('502 command unsupported');
            }
        });
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening'); state.port = server.address().port;
    return state;
};
