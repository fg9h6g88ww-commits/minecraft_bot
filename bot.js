const mineflayer = require('mineflayer')
const fs = require('fs')
const { Vec3 } = require('vec3')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')

const bot = mineflayer.createBot({
    host: 'localhost',
    port: 50177,
    username: 'Bot',
    auth: 'offline'
})

bot.loadPlugin(pathfinder)

process.on('unhandledRejection', (err) => {
    console.log('受け止められなかったエラー: ', err)
})

const directions = {
    north: {x: 0, z: -1},
    south: {x: 0, z: 1},
    east: {x: 1, z: 0},
    west: {x: -1, z: 0}
}

const sides = [
    {x: 0, y: 1, z: 0},
    {x: 0, y: -1, z: 0},
    {x: 1, y: 0, z:0},
    {x: -1, y: 0, z: 0},
    {x: 0, y: 0, z: 1},
    {x: 0, y: 0, z: -1}
]

let chests = {}
if (fs.existsSync('chests.json')) {
    const data = JSON.parse(fs.readFileSync('chests.json', 'utf8'))
    for (const category of Object.keys(data)) {
        const p = data[category]
        chests[category] = new Vec3(p.x, p.y, p.z)
    }
}

const oreItems = ['coal', 'raw_iron', 'raw_copper', 'raw_gold', 'diamond', 'emerald', 'lapis_lazuli', 'redstone']
const otherStones = ['gravel', 'andesite', 'granite', 'diorite']

bot.on('spawn', () => {
    bot.chat('こんにちは、参加しました')
    })

bot.on('chat', (username, message) => {
    try {
        if (username === bot.username) return

        const words = message.split(' ')

        if (message === 'come') {
            comeTo(username).catch((err) => bot.chat('失敗しました: ' + err.message))
        }

        if (message === 'follow') {
            const target = getPlayerEntity(username)
            if (!target) return

            bot.pathfinder.setMovements(makeMovements())
            bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true)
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
            giveInventory(username).catch((err) => bot.chat('失敗しました: ' + err.message))
        }

        if (message === 'look') {
            const pos = bot.entity.position
            const below = bot.blockAt(pos.offset(0, -1, 0))
            const north = bot.blockAt(pos.offset(0, 0, -1))
            const south = bot.blockAt(pos.offset(0, 0, 1))
            const east = bot.blockAt(pos.offset(1, 0, 0))
            const west = bot.blockAt(pos.offset(-1, 0, 0))
            bot.chat('下: ' + below.name + ', 北: ' + north.name + ', 南: ' + south.name + ', 東: ' + east.name + ', 西: ' + west.name)
            bot.chat('足元の素材: ' + below.material)
        }

        if (message === 'mine') {
            mineOre().catch((err) => bot.chat('失敗しました: ' + err.message))
        }

        if (words[0] === 'tunnel') {
            const d = directions[words[1]]
            if (!d) {
                bot.chat(words[1] + 'という方角はわかりません')
                return
            }
            const length = Number(words[2])
            digTunnel(d, length).catch((err) => bot.chat('失敗しました: ' + err.message))
        }

        if (words[0] === 'branch') {
            const d = directions[words[1]]
            if (!d) {
                bot.chat(words[1] + 'という方角はわかりません')
                return
            }
            const mainLength = Number(words[2])
            const branchLength = Number(words[3])
            const interval = Number(words[4])
            branchMine(d, mainLength, branchLength, interval).catch((err) => bot.chat('失敗しました: ' + err.message))
        }

        if (words[0] === 'setchest') {
            const category = words[1]
            const target = getPlayerEntity(username)
            if (!target) return

            const chest = bot.findBlock({
                point: target.position,
                matching: (block) => block.name === 'chest',
                maxDistance: 3
            })
            if (!chest) {
                bot.chat('近くにチェストが見つかりません')
                return
            }

            chests[category] = chest.position
            fs.writeFileSync('chests.json', JSON.stringify(chests, null, 2))
            bot.chat(category + '用のチェストを登録しました: ' + chest.position)
        }

        if (message === 'store')
            storeItems().catch((err) => bot.chat('失敗しました: ' + err.message))

        if (message === 'chests') {
            const categories = Object.keys(chests)
            if (categories.length === 0) {
                bot.chat('登録されているチェストはありません')
                return
            }
            for (const category of categories) {
                const p = chests[category]
                bot.chat(category + ': ' + p.x + ',' + p.y + ',' + p.z)
            }
        }
        
        } catch (err) {
            bot.chat('エラー: ' + err.message)
            console.log(err)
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

    bot.chat(log.name + 'を見つけました')

    const logs =findConnectedBlocks(log, (block) => block.name === log.name)
    bot.pathfinder.setMovements(makeMovements())
    let amount = 0
    for (const block of logs) {
        const p = block.position
        await bot.pathfinder.goto(new goals.GoalGetToBlock(p.x, p.y, p.z))
        await equipToolFor(block)
        await bot.dig(block)
        await collectDrop()
        amount++
    }
    bot.chat(log.name + 'を' + amount + '個切りました')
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

function findConnectedBlocks(startBlock, isTarget) {
    const found = []
    const toCheck = [startBlock.position]
    const checked = new Set()

    while (toCheck.length > 0 && found.length < 64) {
        const pos = toCheck.pop()
        if (checked.has(pos.toString())) continue
        checked.add(pos.toString())

        const block = bot.blockAt(pos)
        if (!block || !isTarget(block)) continue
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

async function giveInventory(username) {
    const player = getPlayerEntity(username)
    if (!player) return

    const pos = player.position
    const face = pos.offset(0, 1.6, 0)
    bot.pathfinder.setMovements(makeMovements())
    await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 1))
    bot.chat('着きました')

    const items = bot.inventory.items()
    bot.chat(items.length + '種類のアイテムを渡します')

    await bot.lookAt(face)
    for (const item of items) {
        await bot.tossStack(item)
    }
}

async function equipBestTool(toolType) {
    const materials = ['netherite', 'diamond', 'iron', 'stone', 'golden', 'wooden']
    const items = bot.inventory.items()

    for (const material of materials) {
        const wantTool = material + '_' + toolType
        const bestTool = items.find((item) => item.name === wantTool)
        if (bestTool) {
            await bot.equip(bestTool, 'hand')
            return
        }
    }
}

function getPlayerEntity(username) {
    const player = bot.players[username]
    if (!player || !player.entity) {
        bot.chat('あなたの姿が見えません')
        return null
    }
    return player.entity
}

function makeMovements() {
    const movements = new Movements(bot)
    movements.scafoldingBlocks = [bot.registry.itemsByName.pumpkin.id]
    return movements
}

async function comeTo(username) {
    const target = getPlayerEntity(username)
    if (!target) return

    const pos = target.position
    bot.pathfinder.setMovements(makeMovements())
    bot.chat('いま行きます')
    await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 1))
    bot.chat('着きました')
}

async function equipToolFor(block) {
    console.log('素材: ', block.name, block.material)
    const toolFor = block.material
    if (!toolFor) return

    let toolType = null
    if (toolFor.startsWith('mineable/')) {
        toolType = toolFor.split('/')[1]
    } else if (toolFor.startsWith('incorrect_for_')) {
        toolType = 'pickaxe'
    }

    if (toolType) await equipBestTool(toolType)
}

async function mineOre() {
    const ore = bot.findBlock({
        matching: (block) => block.name.endsWith('_ore'),
        maxDistance: 32
    })

    if (!ore) {
        bot.chat('近くに鉱石がありません')
        return
    }

    bot.chat(ore.name + 'を見つけました')
    await mineVein(ore)
}

async function digTunnel(d, length) {

    const left = {x: d.z, z: -d.x}
    const right = {x: -d.z, z: d.x}
    const start = bot.entity.position.floored()
    bot.pathfinder.setMovements(makeMovements())
    let amount = 0

    for (let i = 1; i <= length; i++) {

        const feetPos = start.offset(d.x * i, 0, d.z * i)
        const headPos = start.offset(d.x * i, 1, d.z * i)

        await bot.waitForChunksToLoad()

        if (!(await checkInventory(bot.entity.position.floored()))) {
            throw new Error('持ち物がいっぱいなので止まります')
        }

        if (isNextToLiquid(headPos)) {
            bot.chat('この先に液体があるので止まります')
            break
        }

        if (await digIfNeeded(headPos))amount++

        if (isNextToLiquid(feetPos)) {
            bot.chat('この先に液体があるので止まります')
            break
        }

        if (await digIfNeeded(feetPos)) amount++

        await bot.pathfinder.goto(new goals.GoalBlock(feetPos.x, feetPos.y, feetPos.z))

        const overPos = start.offset(d.x * i, 2, d.z * i)
        const underPos = start.offset(d.x * i, -1, d.z * i)
        const leftFeetPos = feetPos.offset(left.x, 0, left.z)
        const rightFeetPos = feetPos.offset(right.x, 0, right.z)
        const leftHeadPos = headPos.offset(left.x, 0, left.z)
        const rightHeadPos = headPos.offset(right.x, 0, right.z)

        if (await digIfOre(overPos, feetPos)) amount++
        if (await digIfOre(leftHeadPos, feetPos)) amount++
        if (await digIfOre(rightHeadPos, feetPos)) amount++
        if (await digIfOre(leftFeetPos, feetPos)) amount++
        if (await digIfOre(rightFeetPos, feetPos)) amount++
        if (await digIfOre(underPos, feetPos)) amount++
    }

    return amount
}

async function digIfNeeded(pos) {
    const block = bot.blockAt(pos)
    if (!block || block.name === 'air') return false

    await equipToolFor(block)
    // console.log('掘る:', block.name, '地面:', bot.entity.onGround, '水中:', bot.entity.isInWater, '道具:', bot.heldItem ? bot.heldItem.name : '素手', '予想時間:', bot.digTime(block))
    let wait = 0
    while (!bot.entity.onGround && wait < 20) {
        await bot.waitForTicks(1)
        wait++
    }
    await bot.dig(block)
    return true
}

async function digIfOre(pos, returnPos) {
    const block = bot.blockAt(pos)
    if (!block || !block.name.endsWith('_ore')) return false
    
    await mineVein(block)
    await bot.pathfinder.goto(new goals.GoalBlock(returnPos.x, returnPos.y, returnPos.z))
    return true
}

async function mineVein(ore) {
    const ores = findConnectedBlocks(ore, (block) => block.name === ore.name)
    bot.pathfinder.setMovements(makeMovements())
    let amount = 0

    for(const block of ores) {
        const p = block.position
        if (isNextToLiquid(p)) {
            bot.chat('この先に液体があるので止まります')
            break
        }
        await bot.pathfinder.goto(new goals.GoalGetToBlock(p.x, p.y, p.z))
        await equipToolFor(block)
        let wait = 0
        while (!bot.entity.onGround && wait < 20) {
        await bot.waitForTicks(1)
        wait++
        }
        console.log('掘る:', block.name, '地面:', bot.entity.onGround, '水中:', bot.entity.isInWater, '道具:', bot.heldItem ? bot.heldItem.name : '素手', '予想時間:', bot.digTime(block))
        console.log('硬さ:', block.hardness, '適正な道具の番号:', block.harvestTools, '持っている道具の番号:', bot.heldItem ? bot.heldItem.type : 'なし')
        await bot.dig(block)
        await collectDrop()
        amount++
    }

    bot.chat(ore.name + 'を' + amount + '個掘りました')
}

function isNextToLiquid(pos) {
    for (const side of sides) {
        const blockPos = pos.offset(side.x, side.y, side.z)
        const block = bot.blockAt(blockPos)
        if (!block || block.name ==='lava' || block.name === 'water') {
            console.log('危険と判断: ', block ? block.name : 'ブロックが読めない', pos.offset(side.x, side.y, side.z))
            return true
        }
    }
    return false
}

async function branchMine(d, mainLength, branchLength, interval) {
    const left = {x: d.z, z: -d.x}
    const right = {x: -d.z, z: d.x}
    bot.pathfinder.setMovements(makeMovements())

    const count = Math.floor(mainLength / interval)
    for (let i = 0; i < count; i++) {
        await digTunnel(d, interval)
        const pos = bot.entity.position.floored()
        await digTunnel(left, branchLength)
        await bot.pathfinder.goto(new goals.GoalBlock(pos.x, pos.y, pos.z))
        await digTunnel(right, branchLength)
        await bot.pathfinder.goto(new goals.GoalBlock(pos.x, pos.y, pos.z))
    }
    bot.chat('ブランチマイニングが終わりました')
}

function categoryOf(item) {
    const itemName = item.name
    if (itemName === 'cobblestone') return 'cobblestone'
    if (itemName === 'dirt') return 'dirt'
    if (oreItems.includes(itemName)) return 'ores'
    if (otherStones.includes(itemName)) return 'otherStones'
    return null
}

async function storeItems() {
    bot.pathfinder.setMovements(makeMovements())

    for (const category of Object.keys(chests)) {
        const items = bot.inventory.items().filter((item) => categoryOf(item) === category)
        if (items.length === 0) continue
        
        const pos = chests[category]
        await bot.pathfinder.goto(new goals.GoalGetToBlock(pos.x, pos.y, pos.z))
        
        const container = await bot.openContainer(bot.blockAt(pos))
        for (const item of items) {
            await container.deposit(item.type, null, item.count)
        }
        container.close()
        bot.chat(category + 'をしまいました')
    }
}

async function checkInventory(returnPos) {
    bot.pathfinder.setMovements(makeMovements())
    const emptySlots = bot.inventory.emptySlotCount()
    if (emptySlots > 2) return true
    
    bot.chat('持ち物がいっぱいなのでしまいに行きます')
    await storeItems()

    const emptySlotsAfter = bot.inventory.emptySlotCount()

    if (emptySlotsAfter <= 2) {
        bot.chat('しまえませんでした')
        return false
    }

    await bot.pathfinder.goto(new goals.GoalBlock(returnPos.x, returnPos.y, returnPos.z))
    return true
}