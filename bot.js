const mineflayer = require('mineflayer')

const bot = mineflayer.createBot({
    host: 'localhost',
    port: 50177,
    username: 'Bot',
    auth: 'offline'
})

bot.on('spawn', () => {
    bot.chat('こんにちは、参加しました')
})

bot.on('chat', (username, message) => {
    if (username === bot.username) return
    bot.chat(message)
})