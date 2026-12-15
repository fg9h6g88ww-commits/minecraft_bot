const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')

const bot = mineflayer.createBot({
    host: 'localhost',
    port: 50177,
    username: 'Bot',
    auth: 'offline'
})

bot.loadPlugin(pathfinder)

bot.on('spawn', () => {
    bot.chat('こんにちは、参加しました')
})

bot.on('chat', (username, message) => {
    if (username === bot.username) return
    
    if (message === 'come') {
        const player = bot.players[username]
        if (!player || !player.entity) {
            bot.chat('あなたの姿が見えません')
            return
        }

        const pos = player.entity.position
        bot.pathfinder.setMovements(new Movements(bot))
        bot.pathfinder.setGoal(new goals.GoalNear(pos.x, pos.y, pos.z, 1))
        bot.chat('今行きます')
    }

    if (message === 'follow') {
        const player = bot.players[username]
        if (!player || !player.entity) {
            bot.chat('あなたの姿が見えません')
            return
        }

        bot.pathfinder.setMovements(new Movements(bot))
        bot.pathfinder.setGoal(new goals.GoalFollow(player.entity, 2), true)
        bot.chat('付いていきます')
    }

    if (message === 'stop') {
        bot.pathfinder.stop()
        bot.chat('その場で止まります')
    }
})

bot.on('goal_reached', () => {
    bot.chat('着きました')
})