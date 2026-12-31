import { ControlsBase, Controls } from "./ControlsBase";
import { WritableSignal } from "@signe/reactive";
import { joypad, withLibrary } from "../engine/libraries";

/**
 * Gamepad configuration interface
 * 
 * @example
 * ```ts
 * const gamepadConfig: GamepadConfig = {
 *   enabled: true,
 *   buttonMapping: {
 *     'button_0': 'action',
 *     'button_1': 'back'
 *   },
 *   axisMapping: {
 *     'top': 'up',
 *     'bottom': 'down',
 *     'left': 'left',
 *     'right': 'right'
 *   },
 *   moveInterval: 400,
 *   stepInterval: 200,
 *   onConnect: () => console.log('Gamepad connected!'),
 *   onDisconnect: () => console.log('Gamepad disconnected!')
 * };
 * ```
 */
export interface GamepadConfig {
    /** Whether gamepad is enabled (default: true) */
    enabled?: boolean;
    /** Mapping of gamepad button names to control names */
    buttonMapping?: {
        [buttonName: string]: string; // e.g., 'button_0' -> 'action'
    };
    /** Mapping of axis directions to control directions */
    axisMapping?: {
        [axisDirection: string]: string; // e.g., 'top' -> 'up'
    };
    /**
     * How far an axis of the left stick must be pushed to count, from 0 to 1 (default: 0.5).
     * Pushed in a corner, the stick holds two directions.
     */
    axisThreshold?: number;
    /** Interval in milliseconds for repeating movement actions (default: 400) */
    moveInterval?: number;
    /**
     * Minimum time in milliseconds between two applications of the same stick
     * direction while the stick stays pushed. A number applies to every
     * direction; an object maps a control name (or `default`) to an interval.
     * Without it a direction is applied on every frame, which suits continuous
     * movement but makes menu cursors race through their entries.
     */
    stepInterval?: number | { [controlName: string]: number };
    /** Callback called when a gamepad is connected */
    onConnect?: () => void;
    /** Callback called when a gamepad is disconnected */
    onDisconnect?: () => void;
    /** Signal that tracks gamepad connection status (optional) */
    gamepadConnected?: WritableSignal<boolean>;
}

/**
 * Default button mapping
 */
const DEFAULT_BUTTON_MAPPING: { [buttonName: string]: string } = {
    'button_0': 'action',
    'button_1': 'back',
    'button_9': 'back'
};

/**
 * Default axis mapping
 */
const DEFAULT_AXIS_MAPPING: { [axisDirection: string]: string } = {
    'top': 'up',
    'bottom': 'down',
    'left': 'left',
    'right': 'right'
};

/**
 * Gamepad input controls implementation
 * 
 * Handles gamepad input events using joypad.js library and maps them to control actions.
 * Supports button presses and analog stick movement with configurable mappings.
 * 
 * The gamepad controls are automatically activated when joypad.js is available and enabled.
 * 
 * @example
 * ```ts
 * const gamepadControls = new GamepadControls();
 * gamepadControls.setInputs({
 *   up: {
 *     repeat: true,
 *     bind: 'up',
 *     keyDown() {
 *       console.log('Up pressed');
 *     }
 *   }
 * });
 * gamepadControls.updateGamepadConfig({
 *   enabled: true,
 *   buttonMapping: {
 *     'button_0': 'action'
 *   }
 * });
 * gamepadControls.start();
 * ```
 */
export class GamepadControls extends ControlsBase {
    private gamepadEnabled: boolean = true;
    private gamepadConfig: GamepadConfig = {
        enabled: true,
        buttonMapping: DEFAULT_BUTTON_MAPPING,
        axisMapping: DEFAULT_AXIS_MAPPING,
        axisThreshold: 0.5,
        moveInterval: 400
    };
    private gamepadMoving: boolean = false;
    private gamepadDirections: { [direction: string]: boolean } = {};
    private gamepadAxisDate: number = 0;
    private gamepadMoveInterval: any = null;
    private joypad: any = null;
    private cancelLoading?: () => void;
    private connectCallbacks: Array<() => void> = [];
    private disconnectCallbacks: Array<() => void> = [];
    private currentPower: number = 0;
    private activeGamepad: any = null;
    private joypadSubscriptions: Array<{ unsubscribe?: () => void } | undefined> = [];
    private lastStepAt: { [direction: string]: number } = {};

    /**
     * Setup gamepad event listeners
     * Initializes joypad.js if available
     */
    protected setupListeners(): void {
        this.initGamepad();
    }

    /**
     * Cleanup gamepad event listeners and intervals
     */
    protected cleanup(): void {
        this.cancelLoading?.();
        this.cancelLoading = undefined;
        for (const subscription of this.joypadSubscriptions) {
            subscription?.unsubscribe?.();
        }
        this.joypadSubscriptions = [];
        if (this.gamepadMoveInterval) {
            clearInterval(this.gamepadMoveInterval);
            this.gamepadMoveInterval = null;
        }
    }

    /**
     * Initialize joypad.js library if available
     */
    private initGamepad(): void {
        if (typeof window === 'undefined') return;
        
        const joypadLib = (window as any)['joypad'];

        if (!joypadLib && typeof navigator.getGamepads === 'function') {
            this.loadJoypad();
            return;
        }

        if (!joypadLib) {
            // No Gamepad API in this browser
            // Set initial state if signal is provided
            if (this.gamepadConfig.gamepadConnected) {
                this.gamepadConfig.gamepadConnected.set(false);
            }
            return;
        }

        // Without the Gamepad API joypad.js leaves an empty object behind
        if (typeof joypadLib.on !== 'function') {
            if (this.gamepadConfig.gamepadConnected) {
                this.gamepadConfig.gamepadConnected.set(false);
            }
            return;
        }

        this.joypad = joypadLib;
        this.applyAxisThreshold();

        // Setup event listeners and keep the subscriptions to remove them on cleanup
        this.joypadSubscriptions = [
            this.joypad.on('connect', () => this.handleGamepadConnect()),
            this.joypad.on('disconnect', () => this.handleGamepadDisconnect()),
            this.joypad.on('button_press', (e: any) => this.handleGamepadButtonPress(e)),
            this.joypad.on('axis_move', (e: any) => this.handleGamepadAxisMove(e))
        ];
    }

    /** joypad.js is downloaded with the first controls. A gamepad connected in the meantime is announced again. */
    private loadJoypad(): void {
        if (this.cancelLoading) return;
        let missed: any;
        const onConnected = (event: Event) => { missed = event; };
        window.addEventListener('gamepadconnected', onConnected);
        const cancel = withLibrary(joypad, 'The gamepad library', () => {
            window.removeEventListener('gamepadconnected', onConnected);
            this.cancelLoading = undefined;
            this.initGamepad();
            if (missed) window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: missed.gamepad }));
        });
        this.cancelLoading = () => {
            window.removeEventListener('gamepadconnected', onConnected);
            cancel();
        };
    }

    /** joypad.js filters the axes itself, with a threshold of 0.8 unless it is told otherwise. */
    private applyAxisThreshold(): void {
        this.joypad?.set?.({ ...this.joypad.settings, axisMovementThreshold: this.gamepadConfig.axisThreshold });
    }

    /**
     * Handle gamepad connection event
     */
    private handleGamepadConnect(): void {
        if (!this.gamepadEnabled || !this.gamepadConfig.enabled) return;
        
        // Start movement processing interval
        this.gamepadMoveInterval = setInterval(() => {
            this.processGamepadMovement();
        }, this.gamepadConfig.moveInterval || 400);

        // Update gamepadConnected signal if provided
        if (this.gamepadConfig.gamepadConnected) {
            this.gamepadConfig.gamepadConnected.set(true);
        }

        // Call all registered connect callbacks
        this.connectCallbacks.forEach(callback => callback());
    }

    /**
     * Handle gamepad disconnection event
     */
    private handleGamepadDisconnect(): void {
        // Stop movement interval
        if (this.gamepadMoveInterval) {
            clearInterval(this.gamepadMoveInterval);
            this.gamepadMoveInterval = null;
        }
        
        // Reset states
        this.gamepadMoving = false;
        this.releaseDirections();
        this.activeGamepad = null;
        this.gamepadDirections = {};
        this.gamepadAxisDate = 0;
        this.currentPower = 0;

        // Update gamepadConnected signal if provided
        if (this.gamepadConfig.gamepadConnected) {
            this.gamepadConfig.gamepadConnected.set(false);
        }

        // Call all registered disconnect callbacks
        this.disconnectCallbacks.forEach(callback => callback());
    }

    /**
     * Handle gamepad button press event
     * 
     * @param e - Button press event from joypad.js
     */
    private handleGamepadButtonPress(e: any): void {
        if (!this.gamepadEnabled || !this.gamepadConfig.enabled) return;
        if (this.stop) return;

        const { buttonName } = e.detail;
        const buttonMapping = this.gamepadConfig.buttonMapping || DEFAULT_BUTTON_MAPPING;
        const controlName = buttonMapping[buttonName];

        if (controlName) {
            // Apply the control action (press and release)
            this.applyControl(controlName).catch(() => {
                // Ignore errors
            });
        }
    }

    /**
     * Position of the left stick of the gamepad in use. The right stick moves nothing.
     */
    private readLeftStick(): { x: number; y: number } | null {
        const axes = this.activeGamepad?.axes;
        return axes ? { x: axes[0] || 0, y: axes[1] || 0 } : null;
    }

    /**
     * Handle gamepad axis movement event
     * 
     * joypad.js sends one event for each axis pushed past the threshold, on every frame.
     * The two axes of the left stick are read together, so that a diagonal keeps two directions.
     * 
     * @param e - Axis move event from joypad.js
     */
    private handleGamepadAxisMove(e: any): void {
        if (!this.gamepadEnabled || !this.gamepadConfig.enabled) return;
        if (this.stop) return;

        const { axis, gamepad, directionOfMovement } = e.detail;
        // Not `stickMoved`: joypad.js gives a wrong name on a gamepad that does not have 4 axes
        if (axis > 1) return;
        if (gamepad) this.activeGamepad = gamepad;

        const moved: string[] = [];
        const stick = this.readLeftStick();
        if (stick) {
            // In a corner, the event of the horizontal axis has already handled both on this frame
            const sentFrom = this.joypad?.settings?.axisMovementThreshold ?? 0;
            if (axis === 1 && Math.abs(stick.x) > sentFrom) return;

            const threshold = this.gamepadConfig.axisThreshold ?? 0.5;
            if (Math.abs(stick.x) > threshold) moved.push(stick.x < 0 ? 'left' : 'right');
            if (Math.abs(stick.y) > threshold) moved.push(stick.y < 0 ? 'top' : 'bottom');
        } else {
            moved.push(directionOfMovement);
        }
        if (!moved.length) return;

        this.gamepadMoving = true;
        this.gamepadAxisDate = Date.now();

        // Map joypad directions to control directions
        const axisMapping = this.gamepadConfig.axisMapping || DEFAULT_AXIS_MAPPING;
        const directions: { [direction: string]: boolean } = {};
        for (const direction of moved) {
            directions[axisMapping[direction] || DEFAULT_AXIS_MAPPING[direction]] = true;
        }

        this.releaseDirections(directions);
        this.gamepadDirections = directions;

        // Trigger movement with power
        this.processGamepadMovement();
    }

    /**
     * Release the directions held by the stick, except the ones that stay pushed
     */
    private releaseDirections(kept: { [direction: string]: boolean } = {}): void {
        for (const direction in this.gamepadDirections) {
            if (kept[direction]) continue;
            this.applyControl(direction, false).catch(() => {
                // Ignore errors
            });
        }
    }

    /**
     * Process continuous gamepad movement
     * Called at intervals to repeat movement actions while axes are active
     */
    private processGamepadMovement(): void {
        if (!this.gamepadMoving) return;
        if (this.stop) return;

        // How far the stick is pushed, whatever its direction
        const stick = this.readLeftStick();
        if (stick) this.currentPower = Math.min(1, Math.hypot(stick.x, stick.y));

        const now = Date.now();
        for (const direction in this.gamepadDirections) {
            if (this.gamepadDirections[direction]) {
                const stepInterval = this.getStepInterval(direction);
                if (stepInterval) {
                    if (now - (this.lastStepAt[direction] ?? 0) < stepInterval) continue;
                    this.lastStepAt[direction] = now;
                }
                this.applyControl(direction, true, { power: this.currentPower }).catch(() => {
                    // Ignore errors
                });
            }
        }
    }

    /**
     * Minimum delay between two applications of a stick direction, 0 when unset
     */
    private getStepInterval(direction: string): number {
        const step = this.gamepadConfig.stepInterval;
        if (typeof step === 'number') return step;
        if (step) return step[direction] ?? step['default'] ?? 0;
        return 0;
    }

    /**
     * Process gamepad inputs each step
     * Handles timeout for stopping movements after axis inactivity
     */
    protected preStep(): void {
        if (this.stop) return;

        // Stop movements if no axis input for 100ms
        const now = Date.now();
        if (now - this.gamepadAxisDate > 100 && this.gamepadMoving) {
            this.lastStepAt = {};
            this.gamepadMoving = false;
            this.releaseDirections();
            this.gamepadDirections = {};
        }
    }

    /**
     * Update gamepad configuration
     * Merges provided config with defaults
     * Automatically registers callbacks from config
     * 
     * @param config - Partial gamepad configuration
     */
    updateGamepadConfig(config: Partial<GamepadConfig>): void {
        // Remove old callbacks if they were registered
        if (this.gamepadConfig.onConnect) {
            this.offConnect(this.gamepadConfig.onConnect);
        }
        if (this.gamepadConfig.onDisconnect) {
            this.offDisconnect(this.gamepadConfig.onDisconnect);
        }

        this.gamepadConfig = {
            enabled: config.enabled !== undefined ? config.enabled : true,
            buttonMapping: config.buttonMapping || DEFAULT_BUTTON_MAPPING,
            axisMapping: config.axisMapping || DEFAULT_AXIS_MAPPING,
            axisThreshold: config.axisThreshold || 0.5,
            moveInterval: config.moveInterval || 400,
            stepInterval: config.stepInterval,
            onConnect: config.onConnect,
            onDisconnect: config.onDisconnect,
            gamepadConnected: config.gamepadConnected
        };
        this.applyAxisThreshold();

        // Register new callbacks if provided
        if (this.gamepadConfig.onConnect) {
            this.onConnect(this.gamepadConfig.onConnect);
        }
        if (this.gamepadConfig.onDisconnect) {
            this.onDisconnect(this.gamepadConfig.onDisconnect);
        }
    }

    /**
     * Extract gamepad config from controls configuration and update
     * Note: Callbacks are stored but not automatically registered, they should be registered in mount()
     * 
     * @param inputs - Controls configuration that may contain a 'gamepad' property
     */
    extractGamepadConfig(inputs: Controls & { gamepad?: GamepadConfig }): void {
        if (inputs.gamepad) {
            this.updateGamepadConfig(inputs.gamepad);
        }
    }

    /**
     * Get the current gamepad configuration
     * 
     * @returns The gamepad configuration object
     */
    getGamepadConfig(): GamepadConfig {
        return this.gamepadConfig;
    }

    /**
     * Apply a control action programmatically
     * Uses the bound controls to trigger actions
     * 
     * @param controlName - Name of the control
     * @param isDown - Whether the control is pressed (true) or released (false)
     * @param payload - Optional payload to pass to keyDown/keyUp callbacks (e.g., { power: 0.8 })
     * @returns Promise that resolves when the action is complete
     */
    async applyControl(controlName: string | number, isDown?: boolean, payload?: any): Promise<void> {
        const control = this._controlsOptions[controlName];
        if (!control) return;

        // Find the bound key for this control
        const boundKeys = Object.keys(this.boundKeys);
        for (const keyName of boundKeys) {
            const boundKey = this.boundKeys[keyName];
            if (boundKey.actionName === String(controlName)) {
                // Execute the control callback
                if (isDown === undefined) {
                    // Press and release (simulate button press)
                    if (boundKey.options.keyDown) {
                        let parameters = payload ?? boundKey.parameters;
                        if (typeof parameters === "function") {
                            parameters = parameters();
                        }
                        boundKey.options.keyDown(boundKey, parameters);
                    }
                    // Release after a short delay (similar to keyboard)
                    return new Promise((resolve) => {
                        setTimeout(() => {
                            if (boundKey.options.keyUp) {
                                let parameters = payload ?? boundKey.parameters;
                                if (typeof parameters === "function") {
                                    parameters = parameters();
                                }
                                boundKey.options.keyUp(boundKey, parameters);
                            }
                            resolve();
                        }, 200);
                    });
                } else if (isDown) {
                    if (boundKey.options.keyDown) {
                        let parameters = payload ?? boundKey.parameters;
                        if (typeof parameters === "function") {
                            parameters = parameters();
                        }
                        boundKey.options.keyDown(boundKey, parameters);
                    }
                } else {
                    if (boundKey.options.keyUp) {
                        let parameters = payload ?? boundKey.parameters;
                        if (typeof parameters === "function") {
                            parameters = parameters();
                        }
                        boundKey.options.keyUp(boundKey, parameters);
                    }
                }
                break;
            }
        }
    }

    /**
     * Override setInputs to extract gamepad config
     */
    setInputs(inputs: Controls & { gamepad?: GamepadConfig }): void {
        super.setInputs(inputs);
        this.extractGamepadConfig(inputs);
    }

    /**
     * Register a callback to be called when a gamepad is connected
     * 
     * @param callback - Function to call when gamepad connects
     * @example
     * ```ts
     * gamepadControls.onConnect(() => {
     *   console.log('Gamepad connected!');
     * });
     * ```
     */
    onConnect(callback: () => void): void {
        this.connectCallbacks.push(callback);
    }

    /**
     * Register a callback to be called when a gamepad is disconnected
     * 
     * @param callback - Function to call when gamepad disconnects
     * @example
     * ```ts
     * gamepadControls.onDisconnect(() => {
     *   console.log('Gamepad disconnected!');
     * });
     * ```
     */
    onDisconnect(callback: () => void): void {
        this.disconnectCallbacks.push(callback);
    }

    /**
     * Remove a connect callback
     * 
     * @param callback - Callback to remove
     */
    offConnect(callback: () => void): void {
        const index = this.connectCallbacks.indexOf(callback);
        if (index > -1) {
            this.connectCallbacks.splice(index, 1);
        }
    }

    /**
     * Remove a disconnect callback
     * 
     * @param callback - Callback to remove
     */
    offDisconnect(callback: () => void): void {
        const index = this.disconnectCallbacks.indexOf(callback);
        if (index > -1) {
            this.disconnectCallbacks.splice(index, 1);
        }
    }

    /**
     * Check if gamepad is currently connected
     * 
     * @returns true if gamepad is connected, false otherwise
     */
    isConnected(): boolean {
        return this.gamepadMoveInterval !== null;
    }

    /**
     * Reinitialize gamepad listeners
     * Useful if joypad.js becomes available after initialization
     * 
     * @example
     * ```ts
     * // If joypad.js loads later
     * gamepadControls.reinit();
     * ```
     */
    reinit(): void {
        if (!this.joypad) {
            this.initGamepad();
        }
    }
}
