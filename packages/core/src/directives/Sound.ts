import { effect } from '@signe/reactive';
import type { Howl } from 'howler';
import { Container } from 'pixi.js';
import { Subscription } from 'rxjs';
import { Directive, registerDirective } from '../engine/directive';
import { Element } from '../engine/reactive';
import { howler, withLibrary } from '../engine/libraries';
import { calculateDistance, error } from '../engine/utils';

const EVENTS = ['load', 'loaderror', 'playerror', 'play', 'end', 'pause', 'stop', 'mute', 'volume', 'rate', 'seek', 'fade', 'unlock']

/**
 * Sound directive for playing audio with support for spatial audio and multiple sound sources
 * 
 * This directive manages audio playback using Howler.js library. It supports:
 * - Single or multiple sound sources
 * - Spatial audio with distance-based volume calculation
 * - All standard audio controls (play, pause, volume, etc.)
 * - Event handling for audio lifecycle
 * 
 */
export class Sound extends Directive {
    private sounds: Howl[] = []
    private eventsFn: ((...args: any[]) => void)[] = []
    private maxVolume: number = 1
    private maxDistance: number = 100
    private tickSubscription?: Subscription
    private cancelLoading?: () => void
    /** What changed while the sound library was loading */
    private updates: any = {}

    onInit(element: Element<Container>) { }

    onMount(element: Element<Container>) {
        const { props } = element
        const propsSound = props.sound.value ?? props.sound

        // Check if src is null or undefined
        if (!propsSound.src) {
            return
        }

        if (propsSound.spatial && !props.context.soundListenerPosition) {
            throw new error('SoundListenerPosition directive is required for spatial sound in component parent')
        }

        this.cancelLoading = withLibrary(howler, 'The sound library', ({ Howl }) => {
            this.createSounds(Howl, element, { ...propsSound, ...this.updates })
        })
    }

    private createSounds(HowlClass: typeof Howl, element: Element<Container>, propsSound: any) {
        const { props } = element
        const tick = props.context.tick
        const { src, autoplay, loop, volume, spatial } = propsSound
        
        // Handle multiple sources
        const sources = Array.isArray(src) ? src : [src]

        // Create Howl instances for each source
        for (const source of sources) {
            if (!source) continue // Skip null/undefined sources
            
            const sound = new HowlClass({
                src: source,
                autoplay,
                loop,
                volume
            })
 
            // Add event listeners for each sound
            for (let event of EVENTS) {
                if (!propsSound[event]) continue
                const fn = propsSound[event]
                this.eventsFn.push(fn)
                sound.on(event, fn);
            }
            
            this.sounds.push(sound)
        }

        // Setup spatial audio if enabled
        if (spatial && this.sounds.length > 0) {
            const { x: listenerX, y: listenerY } = props.context.soundListenerPosition
            this.tickSubscription = effect(() => {
                tick()
                const { x, y } = element.componentInstance
                const distance = calculateDistance(x, y, listenerX(), listenerY());
                const volume = Math.max(this.maxVolume - (distance / this.maxDistance), 0)
                
                // Apply volume to all sounds
                this.sounds.forEach(sound => sound.volume(volume))
            }).subscription
        }

        this.onUpdate(propsSound)
    }

    onUpdate(props: any, _element?: Element<any>, changed?: string) {
        let soundProps = props.value ?? props
        if (changed) {
            // Only this property: applying `playing` or `seek` again would start or move the sound
            const [name] = changed.split('.')
            soundProps = { [name]: soundProps[name] }
        }
        if (!howler.current) Object.assign(this.updates, soundProps)
        const { volume, loop, mute, seek, playing, rate, spatial } = soundProps
        // Apply updates to all sounds
        this.sounds.forEach(sound => {
            if (volume !== undefined) sound.volume(volume)
            if (loop !== undefined) sound.loop(loop)
            if (mute !== undefined) sound.mute(mute)
            if (seek !== undefined) sound.seek(seek)
            if (playing !== undefined) {
                if (playing) sound.play()
                else sound.pause()
            }
            if (rate !== undefined) sound.rate(rate)
        })
        
        // Update spatial audio settings
        if (spatial) {
            // A signal which contains an object gives it in `value`
            const { maxVolume, maxDistance } = spatial.value ?? spatial
            this.maxVolume = maxVolume ?? this.maxVolume
            this.maxDistance = maxDistance ?? this.maxDistance
        }
    }

    onDestroy() {
        this.cancelLoading?.()
        // Stop and clean up all sounds
        this.sounds.forEach(sound => {
            sound.stop()
            
            // Remove event listeners
            for (let event of EVENTS) {
                const eventFn = this.eventsFn.find(fn => fn === this.eventsFn[event])
                if (eventFn) {
                    sound.off(event, eventFn);
                }
            }
        })
        
        this.sounds = []
        this.eventsFn = []
        this.tickSubscription?.unsubscribe()
    }
}

/**
 * SoundListenerPosition directive for spatial audio
 * 
 * This directive provides the listener position for spatial audio calculations.
 * It should be placed on a parent component that contains spatial sound sources.
 * 
 * @example
 * ```tsx
 * <Player soundListenerPosition={{ x: playerX, y: playerY }}>
 *   <Enemy sound={{ src: 'growl.mp3', spatial: { maxDistance: 100 } }} />
 * </Player>
 * ```
 */
class SoundListenerPosition extends Directive {
    onMount(element: Element<any>) {
        element.props.context.soundListenerPosition = element.propObservables?.soundListenerPosition
    }
    onInit(element: Element<any>) { }
    onUpdate(props: any) { }
    onDestroy() { }
}

registerDirective('sound', Sound)
registerDirective('soundListenerPosition', SoundListenerPosition)