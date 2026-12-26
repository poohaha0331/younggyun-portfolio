import { Game } from './Game.js'
import { HScroll } from './HScroll.js'

/**
 * STORE 24 page of the menu: a list of project cards, each opening its own detail view.
 * The preview image on the left follows the selected project.
 */
export class ProjectsMenu
{
    constructor()
    {
        this.game = Game.getInstance()
        this.item = this.game.menu.items.get('projects')

        if(!this.item)
            return

        this.content = this.item.contentElement
        this.list = this.content.querySelector('.js-project-list')
        this.details = [...this.content.querySelectorAll('.js-project-detail')]
        this.previewImage = this.item.previewElement?.querySelector('img')
        this.defaultPreview = this.previewImage?.getAttribute('src')

        for(const card of this.content.querySelectorAll('.js-project-card'))
        {
            card.addEventListener('click', (event) =>
            {
                event.preventDefault()
                this.show(card.dataset.project, true)
            })
        }

        // Project cards of the career page
        for(const card of this.game.menu.element.querySelectorAll('.js-open-project'))
        {
            card.addEventListener('click', (event) =>
            {
                event.preventDefault()
                this.game.menu.open('projects')
                this.show(card.dataset.project)
            })
        }

        for(const button of this.content.querySelectorAll('.js-project-back'))
        {
            button.addEventListener('click', (event) =>
            {
                event.preventDefault()
                this.show(null, true)
            })
        }

        // Rows that scroll sideways (project list, FIT-BTI screens, career timeline)
        this.rows = HScroll.createAll(this.game.menu.element)

        // Demo videos stop when their page is left
        this.videos = [...this.content.querySelectorAll('.js-project-video')]
        this.item.events.on('close', () =>
        {
            this.pauseVideos()
        })

        // Going to another page of the menu
        this.game.menu.events.on('open', () =>
        {
            this.pauseVideos()
        })

        // Always start from the list when the page is opened again
        this.item.events.on('open', () =>
        {
            this.show(null)
        })
    }

    pauseVideos()
    {
        for(const video of this.videos)
            video.pause()
    }

    show(name, withSound = false)
    {
        this.pauseVideos()
        this.list.hidden = name !== null

        if(name)
            this.game.achievements?.setProgress('projectsOpened', name)

        for(const detail of this.details)
            detail.hidden = detail.dataset.project !== name

        // Length and controls of the video are ready as soon as its page is shown
        const video = this.videos.find(video => video.closest('.js-project-detail').dataset.project === name)
        if(video)
            video.preload = 'metadata'

        if(this.previewImage)
            this.previewImage.src = name ? `ui/previews/project-${name}.webp` : this.defaultPreview

        this.content.scrollTop = 0
        const inner = this.content.querySelector('.content-inner')
        if(inner)
            inner.scrollTop = 0

        const sound = withSound ? this.game.audio.groups.get('click') : null
        if(sound)
            sound.play(true)
    }
}
