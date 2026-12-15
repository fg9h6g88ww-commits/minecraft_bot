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

        bot.on('goal_reached', () => {
            bot.chat('着きました')
        })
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

    if (message === 'chop') {
        chopTree().catch((err) => bot.chat('失敗しました: ' + err.message))
    }

    if (message === 'inv') {
        const items = bot.inventory.items()
        if (items.length === 0) {
            bot.chat('何も持っていません')
            return
        }
        const text = items.map((item) => item.name + ' x' + item.count).join(', ')
        bot.chat(text)
    }

    if (message === 'give') {
        const player = bot.players[username]
        giveInventory(player).catch((err) => bot.chat('失敗しました: ' + err.message))
    }
})

async function chopTree() {
    const log = bot.findBlock({
        matching: (block) => block.name.endsWith('_log'),
        maxDistance: 32
    })

    if (!log) {
        bot.chat('近くに原木がありません')
        return
    }

    bot.chat('原木を見つけました')

    const logs =findConnectedLogs(log)
    bot.pathfinder.setMovements(new Movements(bot))
    await equipAxe()
    let amount = 0
    for (const block of logs) {
        await bot.pathfinder.goto(new goals.GoalLookAtBlock(block.position, bot.world))
        await bot.dig(block)
        await collectDrop()
        amount++
    }
    bot.chat(amount + 'つ切りました')
}

async function collectDrop() {
    await bot.waitForTicks(10)

    const item = bot.nearestEntity((entity) =>
        entity.name === 'item' &&
        entity.position.distanceTo(bot.entity.position) < 8
    )

    if (!item) return
    const pos = item.position
    await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 1))
}

function findConnectedLogs(startBlock) {
    const found = []
    const toCheck = [startBlock.position]
    const checked = new Set()

    while (toCheck.length > 0 && found.length < 64) {
        const pos = toCheck.pop()
        if (checked.has(pos.toString())) continue
        checked.add(pos.toString())

        const block = bot.blockAt(pos)
        if (!block || !block.name.endsWith('_log')) continue
        found.push(block)

        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                for (let dz = -1; dz <= 1; dz++) {
                    toCheck.push(pos.offset(dx, dy, dz))
                }
            } 
        }
    }
    return found
}

async function giveInventory(player) {
    if (!player || !player.entity) {
            bot.chat('あなたの姿が見えません')
            return
        }

    const pos = player.entity.position
    const face = pos.offset(0, 1.6, 0)
    bot.pathfinder.setMovements(new Movements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 1))

    const items = bot.inventory.items()

    await bot.lookAt(face)
    for (const item of items) {
        await bot.tossStack(item)
    }
}

async function equipAxe() {
    const axeRanking = ['netherite_axe', 'diamond_axe', 'iron_axe', 'stone_axe', 'golden_axe', 'wooden_axe']
    const items = bot.inventory.items()

    for (const axeName of axeRanking) {
        const axe = items.find((item) => item.name === axeName)
        if (axe) {
            await bot.equip(axe, 'hand')
            return
        }
    }
}