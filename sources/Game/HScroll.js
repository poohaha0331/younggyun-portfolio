/**
 * Row that scrolls sideways: drag with the mouse (it glides on), swipe on touch screens,
 * the bar underneath and, with a mouse, round arrow buttons.
 * Bar and arrows only show while there is more than fits.
 */
export class HScroll
{
    static createAll(root)
    {
        return [...root.querySelectorAll('.js-hscroll')].map(element => new HScroll(element))
    }

    constructor(element)
    {
        this.element = element
        this.list = element.querySelector('.js-hscroll-list')
        this.frame = null

        this.setBar()
        this.setArrows()
        this.setDrag()

        this.list.addEventListener('scroll', () => this.update(), { passive: true })

        // Also fires when the page of the menu gets shown
        const observer = new ResizeObserver(() => this.update())
        observer.observe(this.list)
        for(const item of this.list.children)
            observer.observe(item)

        this.update()
    }

    get max()
    {
        return Math.max(0, this.list.scrollWidth - this.list.clientWidth)
    }

    setBar()
    {
        this.bar = document.createElement('div')
        this.bar.className = 'hs-bar'
        this.bar.setAttribute('aria-hidden', 'true')
        this.thumb = document.createElement('i')
        this.bar.append(this.thumb)
        this.element.append(this.bar)

        let grab = null
        const move = (event) =>
        {
            const bounds = this.bar.getBoundingClientRect()
            const room = bounds.width - this.thumb.offsetWidth
            this.list.scrollLeft = (event.clientX - bounds.left - grab) / room * this.max
        }

        this.bar.addEventListener('pointerdown', (event) =>
        {
            if(event.button !== 0)
                return

            event.preventDefault()
            this.stop()

            const thumb = this.thumb.getBoundingClientRect()
            const onThumb = event.clientX >= thumb.left && event.clientX <= thumb.right
            grab = onThumb ? event.clientX - thumb.left : thumb.width / 2

            this.bar.setPointerCapture(event.pointerId)
            this.element.classList.add('is-moving')
            move(event)
        })
        this.bar.addEventListener('pointermove', (event) =>
        {
            if(grab !== null)
                move(event)
        })
        const end = () =>
        {
            grab = null
            this.element.classList.remove('is-moving')
        }
        this.bar.addEventListener('pointerup', end)
        this.bar.addEventListener('pointercancel', end)
        this.bar.addEventListener('lostpointercapture', end)
    }

    setArrows()
    {
        this.arrows = [ [ -1, '이전 카드 보기', 'm15 5-7 7 7 7' ], [ 1, '다음 카드 보기', 'm9 5 7 7-7 7' ] ].map(([ direction, label, path ]) =>
        {
            const button = document.createElement('button')
            button.className = `hs-arrow ${direction < 0 ? 'is-previous' : 'is-next'}`
            button.setAttribute('aria-label', label)
            button.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
            button.addEventListener('click', () => this.step(direction))
            this.element.append(button)
            return button
        })
    }

    // One card further
    step(direction)
    {
        const [ first, second ] = this.list.children
        const size = second ? second.offsetLeft - first.offsetLeft : this.list.clientWidth
        const from = this.list.scrollLeft
        const to = Math.min(this.max, Math.max(0, (Math.round(from / size) + direction) * size))
        const start = performance.now()

        this.stop()
        const tick = (now) =>
        {
            const progress = Math.min(1, Math.max(0, (now - start) / 380))
            this.list.scrollLeft = from + (to - from) * (1 - Math.pow(1 - progress, 3))
            this.frame = progress < 1 ? requestAnimationFrame(tick) : null
        }
        this.frame = requestAnimationFrame(tick)
    }

    setDrag()
    {
        let drag = null
        let dragged = false

        this.list.addEventListener('dragstart', (event) => event.preventDefault())

        this.list.addEventListener('pointerdown', (event) =>
        {
            dragged = false
            this.stop()

            // Fingers scroll the row natively
            if(event.pointerType !== 'mouse' || event.button !== 0 || this.max === 0)
                return

            drag = { id: event.pointerId, x: event.clientX, scroll: this.list.scrollLeft, moves: [ [ event.timeStamp, event.clientX ] ] }
        })

        this.list.addEventListener('pointermove', (event) =>
        {
            if(!drag || event.pointerId !== drag.id)
                return

            const distance = event.clientX - drag.x

            // A few pixels of trembling are still a click on the card
            if(!dragged)
            {
                if(Math.abs(distance) < 6)
                    return

                dragged = true
                this.list.setPointerCapture(event.pointerId)
                this.element.classList.add('is-moving')
            }

            this.list.scrollLeft = drag.scroll - distance
            drag.moves.push([ event.timeStamp, event.clientX ])
            drag.moves = drag.moves.filter(([ time ]) => event.timeStamp - time < 100)
        })

        const end = (event) =>
        {
            if(!drag || event.pointerId !== drag.id)
                return

            if(dragged && event.type === 'pointerup')
            {
                // Only the last moment counts: holding still before letting go leaves the row where it is
                const recent = drag.moves.filter(([ time ]) => event.timeStamp - time < 100)
                if(recent.length)
                    this.glide((recent[0][1] - event.clientX) / Math.max(event.timeStamp - recent[0][0], 16))
            }

            drag = null
            this.element.classList.remove('is-moving')
        }
        this.list.addEventListener('pointerup', end)
        this.list.addEventListener('pointercancel', end)
        this.list.addEventListener('lostpointercapture', end)

        // Letting go of a drag must not open the card under the mouse
        this.element.addEventListener('click', (event) =>
        {
            if(dragged && this.list.contains(event.target))
            {
                event.preventDefault()
                event.stopPropagation()
            }
            dragged = false
        }, true)
    }

    // Keep rolling after the mouse is released (speed in px/ms)
    glide(speed)
    {
        speed = Math.max(-3, Math.min(3, speed))
        let position = this.list.scrollLeft
        let last = performance.now()

        const tick = (now) =>
        {
            const delta = Math.min(50, Math.max(0, now - last))
            last = now
            position = Math.min(this.max, Math.max(0, position + speed * delta))
            speed *= Math.exp(- delta / 240)
            this.list.scrollLeft = position
            this.frame = Math.abs(speed) > 0.02 && position > 0 && position < this.max ? requestAnimationFrame(tick) : null
        }
        this.frame = Math.abs(speed) > 0.02 ? requestAnimationFrame(tick) : null
    }

    stop()
    {
        cancelAnimationFrame(this.frame)
        this.frame = null
    }

    reset()
    {
        this.stop()
        this.list.scrollLeft = 0
        this.update()
    }

    update()
    {
        const max = this.max
        if(this.list.clientWidth === 0)
            return

        const more = max > 2
        this.element.classList.toggle('is-scrollable', more)
        this.arrows[0].disabled = !more || this.list.scrollLeft < 2
        this.arrows[1].disabled = !more || this.list.scrollLeft > max - 2

        if(!more)
            return

        const size = Math.max(0.12, this.list.clientWidth / this.list.scrollWidth)
        this.thumb.style.width = `${size * 100}%`
        this.thumb.style.left = `${this.list.scrollLeft / max * (1 - size) * 100}%`

        // Arrows sit halfway up the pictures
        const picture = this.list.querySelector('img')
        if(picture)
        {
            const bounds = picture.getBoundingClientRect()
            this.element.style.setProperty('--hs-middle', `${bounds.top + bounds.height / 2 - this.element.getBoundingClientRect().top}px`)
        }
    }
}
