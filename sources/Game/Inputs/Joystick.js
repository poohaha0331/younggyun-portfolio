import { Events } from '../Events.js'

/**
 * On-screen joystick of phones and tablets (bottom left).
 * It only reports a direction and a strength: Nipple.js turns them into riding.
 */
export class Joystick
{
    constructor()
    {
        this.events = new Events()

        this.element = document.querySelector('.js-joystick')
        this.knob = this.element.querySelector('.js-joystick-knob')

        this.active = false
        this.pointerId = null
        this.deadZone = 0.16
        this.center = { x: 0, y: 0 }
        this.reach = 1
        this.angle = 0
        this.strength = 0

        this.element.addEventListener('pointerdown', (event) => this.start(event))
        this.element.addEventListener('pointermove', (event) => this.move(event))
        this.element.addEventListener('pointerup', (event) => this.end(event))
        this.element.addEventListener('pointercancel', (event) => this.end(event))
        this.element.addEventListener('lostpointercapture', (event) => this.end(event))
        this.element.addEventListener('contextmenu', (event) => event.preventDefault())

        // No emulated mouse events, no scroll, no zoom
        this.element.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false })

        // Never keep riding when the page goes away
        addEventListener('blur', () => this.end())
        document.addEventListener('visibilitychange', () => { if(document.hidden) this.end() })
    }

    start(event)
    {
        if(this.active)
            return

        event.preventDefault()
        event.stopPropagation()

        // Measured at each touch: size and place change with the screen
        const bounding = this.element.getBoundingClientRect()
        this.center.x = bounding.left + bounding.width / 2
        this.center.y = bounding.top + bounding.height / 2
        this.reach = Math.max(1, (bounding.width - this.knob.offsetWidth) / 2)

        this.active = true
        this.pointerId = event.pointerId
        try { this.element.setPointerCapture(event.pointerId) } catch(_error) {}
        this.element.classList.add('is-active', 'is-used')

        this.events.trigger('start')
        this.apply(event)
    }

    move(event)
    {
        if(!this.active || event.pointerId !== this.pointerId)
            return

        event.preventDefault()
        this.apply(event)
    }

    apply(event)
    {
        const x = event.clientX - this.center.x
        const y = event.clientY - this.center.y
        const distance = Math.hypot(x, y)
        const ratio = Math.min(distance / this.reach, 1)

        this.angle = Math.atan2(y, x)
        this.strength = ratio <= this.deadZone ? 0 : (ratio - this.deadZone) / (1 - this.deadZone)

        this.knob.style.transform = `translate(${Math.cos(this.angle) * ratio * this.reach}px, ${Math.sin(this.angle) * ratio * this.reach}px)`

        this.events.trigger('change', [ this.angle, this.strength ])
    }

    end(event = null)
    {
        if(!this.active || (event && event.pointerId !== this.pointerId))
            return

        this.active = false
        this.pointerId = null
        this.strength = 0
        this.knob.style.transform = ''
        this.element.classList.remove('is-active')

        this.events.trigger('end')
    }
}
