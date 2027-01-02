/**
 * Petals or snowflakes that cover the whole screen and blow away again: the way into and out of the growth path.
 *   await flurry.cover('petals')   ...move the rider...   flurry.clear()
 */
const LOOKS = {
    petals: { back: '#ffe1ea', tones: [ [ '#ff9dbf', '#ffdbe7' ], [ '#ffb6cd', '#fff0f5' ], [ '#ffc9a8', '#ffeadb' ], [ '#ffe08a', '#fff6d2' ], [ '#ffffff', '#ffeef4' ] ] },
    snow: { back: '#e6eff8', tones: [ [ '#ffffff', '#f2f8ff' ], [ '#f6faff', '#dbe8f6' ], [ '#ffffff', '#e6effa' ] ] },
}

export class Flurry
{
    constructor(domElement)
    {
        this.canvas = document.createElement('canvas')
        this.canvas.className = 'flurry'
        this.canvas.setAttribute('aria-hidden', 'true')
        this.context = this.canvas.getContext('2d')
        domElement.append(this.canvas)
        this.isCalm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
        this.state = 'off'
    }

    draw(name, tone)
    {
        const size = 256, canvas = document.createElement('canvas'), c = canvas.getContext('2d')
        canvas.width = canvas.height = size
        c.translate(size / 2, size / 2)
        if(name === 'petals')
        {
            const gradient = c.createLinearGradient(0, size * 0.45, 0, - size * 0.45)
            gradient.addColorStop(0, tone[0]); gradient.addColorStop(1, tone[1])
            c.fillStyle = gradient
            c.beginPath(); c.moveTo(0, size * 0.46)
            c.bezierCurveTo(- size * 0.5, size * 0.16, - size * 0.42, - size * 0.42, - size * 0.1, - size * 0.44)
            c.quadraticCurveTo(0, - size * 0.4, 0, - size * 0.32)
            c.quadraticCurveTo(0, - size * 0.4, size * 0.1, - size * 0.44)
            c.bezierCurveTo(size * 0.42, - size * 0.42, size * 0.5, size * 0.16, 0, size * 0.46)
            c.fill()
            c.strokeStyle = tone[0]; c.globalAlpha = 0.5; c.lineWidth = 3
            for(const k of [ - 1, 0, 1 ]) { c.beginPath(); c.moveTo(0, size * 0.4); c.quadraticCurveTo(k * size * 0.16, 0, k * size * 0.14, - size * 0.26); c.stroke() }
        }
        else
        {
            const gradient = c.createRadialGradient(0, 0, 0, 0, 0, size * 0.48)
            gradient.addColorStop(0, tone[0]); gradient.addColorStop(0.62, tone[1]); gradient.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = gradient
            c.beginPath(); c.arc(0, 0, size * 0.48, 0, Math.PI * 2); c.fill()
            c.strokeStyle = '#ffffff'; c.lineWidth = 9; c.lineCap = 'round'
            for(let i = 0; i < 6; i++)
            {
                c.rotate(Math.PI / 3)
                c.beginPath(); c.moveTo(0, 0); c.lineTo(0, - size * 0.32)
                for(const k of [ 0.15, 0.24 ]) { c.moveTo(- size * 0.07, - size * (k + 0.06)); c.lineTo(0, - size * k); c.lineTo(size * 0.07, - size * (k + 0.06)) }
                c.stroke()
            }
        }
        return canvas
    }

    prepare(name)
    {
        const width = this.canvas.width = Math.max(1, Math.round(window.innerWidth)), height = this.canvas.height = Math.max(1, Math.round(window.innerHeight))
        this.look = LOOKS[name]
        this.look.sprites ??= this.look.tones.map((tone) => this.draw(name, tone))

        // One piece for every cell of a grid, so that nothing stays open
        const step = Math.sqrt(width * height / 150), columns = Math.ceil(width / step) + 1, rows = Math.ceil(height / step) + 1
        this.pieces = []
        for(let j = 0; j < rows; j++)
            for(let i = 0; i < columns; i++)
            {
                const x = (i + Math.random() * 0.8 - 0.4) * step, y = (j + Math.random() * 0.8 - 0.4) * step
                this.pieces.push({ x, y, size: step * (1.5 + Math.random() * 0.9), sprite: this.look.sprites[Math.floor(Math.random() * this.look.sprites.length)], turn: Math.random() * 6.3, spin: (Math.random() - 0.5) * 5, late: x / width * 0.35 + Math.random() * 0.25, rise: (Math.random() - 0.5) * 0.7 })
            }
        this.pieces.sort(() => Math.random() - 0.5)
    }

    // amount: 0 = nothing on the screen, 1 = covered. side: -1 from the left, 1 to the right
    paint(amount, side, time)
    {
        const { context, canvas } = this, { width, height } = canvas
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, width, height)
        context.globalAlpha = this.isCalm ? amount : Math.min(1, Math.max(0, (amount - 0.55) / 0.35))
        context.fillStyle = this.look.back
        context.fillRect(0, 0, width, height)
        context.globalAlpha = 1
        if(this.isCalm)
            return

        for(const piece of this.pieces)
        {
            const late = side < 0 ? piece.late : 0.6 - piece.late, k = Math.min(1, Math.max(0, (amount - late) / 0.4))
            if(k === 0)
                continue
            const away = 1 - (1 - (1 - k) ** 2), distance = away * (width * 0.7 + piece.size * 2)
            const x = piece.x + side * distance + Math.sin(time * 1.6 + piece.turn) * 5, y = piece.y + piece.rise * distance * 0.6 + Math.sin(away * 5 + piece.turn) * height * 0.06 * away
            const angle = piece.turn + piece.spin * away + Math.sin(time + piece.turn) * 0.08, cos = Math.cos(angle), sin = Math.sin(angle), half = piece.size / 2
            context.setTransform(cos, sin, - sin, cos, x, y)
            context.drawImage(piece.sprite, - half, - half, piece.size, piece.size)
        }
    }

    run(from, to, side, duration)
    {
        cancelAnimationFrame(this.frame)
        return new Promise((resolve) =>
        {
            const start = performance.now()
            let done = false
            const tick = (now) =>
            {
                const k = Math.min(1, Math.max(0, (now - start) / 1000 / duration))
                this.paint(from + (to - from) * k, side, now / 1000)
                if(k === 1 && ! done)
                {
                    done = true
                    resolve()
                }
                if(k < 1 || to === 1)
                    this.frame = requestAnimationFrame(tick)
            }
            this.frame = requestAnimationFrame(tick)
        })
    }

    async cover(name)
    {
        this.prepare(name)
        this.state = 'covering'
        this.canvas.classList.add('is-visible')
        await this.run(0, 1, - 1, 1.7)
        this.state = 'covered'
    }

    async clear()
    {
        this.state = 'clearing'
        await this.run(1, 0, 1, 1.9)
        this.canvas.classList.remove('is-visible')
        this.canvas.width = this.canvas.height = 1
        this.state = 'off'
    }
}
