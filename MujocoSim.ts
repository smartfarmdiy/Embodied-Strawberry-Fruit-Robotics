/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import * as THREE from 'three';
import { DragStateManager } from './DragStateManager';
import { IkSystem } from './IkSystem';
import { RenderSystem } from './RenderSystem';
import { RobotLoader } from './RobotLoader';
import { SelectionManager } from './SelectionManager';
import { SequenceAnimator } from './SequenceAnimator';
import { MujocoData, MujocoModel, MujocoModule } from './types';
import { getName } from './utils/StringUtils';

/**
 * MujocoSim: The Central Orchestrator.
 * Manages the connection between the MuJoCo WASM engine and the Three.js visualization.
 */
export class MujocoSim {
    mujoco: MujocoModule;      
    mjModel: MujocoModel | null = null;     
    mjData: MujocoData | null = null;      
    mjvOption: InstanceType<MujocoModule['MjvOption']>;   

    renderSys: RenderSystem;
    ikSys: IkSystem;
    dragStateManager: DragStateManager;
    selectionManager: SelectionManager;
    sequenceAnimator: SequenceAnimator;

    frameId: number | null = null; 
    paused = false;
    gripperActuatorId = -1;
    speedMultiplier = 1;
    manualGripStrength = 255; // Default open
    manualControlEnabled = false;
    wheelActuatorIds: number[] = [];
    private residueTimer = 0;
    
    private userIkEnabled = false; 
    private firstIkEnable = true; // Track first enable to enforce default rotation

    // Gizmo Interpolation State
    private gizmoAnim = {
        active: false,
        startPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
        startRot: new THREE.Quaternion(),
        endRot: new THREE.Quaternion(),
        startTime: 0,
        duration: 1000
    };

    constructor(container: HTMLElement, mujocoInstance: MujocoModule) {
        this.mujoco = mujocoInstance;
        this.mjvOption = new this.mujoco.MjvOption();
        
        this.renderSys = new RenderSystem(container, this.mujoco);
        
        this.dragStateManager = new DragStateManager(this.renderSys.scene, this.renderSys.renderer, this.renderSys.camera, container, this.renderSys.controls);
        this.selectionManager = new SelectionManager(this.renderSys.scene, this.renderSys.renderer, this.renderSys.camera, container);
        
        this.ikSys = new IkSystem(this.mujoco, this.renderSys.camera, this.renderSys.renderer.domElement, this.renderSys.controls);
        this.renderSys.simGroup.add(this.ikSys.target); 
        this.renderSys.scene.add(this.ikSys.control as unknown as THREE.Object3D);
        
        this.sequenceAnimator = new SequenceAnimator();
        
        this.renderSys.initLights(this.dragStateManager);
    }

    async init(robotId = 'franka_emika_panda', sceneFile = 'scene.xml', onProgress?: (msg: string) => void) {
        const loader = new RobotLoader(this.mujoco);
        const { isDouble, isStacking } = await loader.load(robotId, sceneFile, onProgress);

        try {
            this.mjModel = this.mujoco.MjModel.loadFromXML(`/working/${sceneFile}`);
            this.mjData = new this.mujoco.MjData(this.mjModel);
        } catch (e: unknown) { 
            const msg = e instanceof Error ? e.message : String(e);
            throw new Error(`Failed to load model: ${msg}`); 
        }

        if (this.mjModel) {
            this.ikSys.gripperSiteId = -1; 
            this.gripperActuatorId = -1;
            for (let i = 0; i < this.mjModel.nsite; i++) {
                 if (getName(this.mjModel, this.mjModel.name_siteadr[i]).includes('tcp')) { 
                     this.ikSys.gripperSiteId = i; break; 
                 }
            }
            for (let i = 0; i < this.mjModel.nu; i++) {
                 const name = getName(this.mjModel, this.mjModel.name_actuatoradr[i]);
                 if (name.includes('gripper')) { 
                     this.gripperActuatorId = i; 
                 }
                 if (name.startsWith('drive_')) {
                     this.wheelActuatorIds.push(i);
                 }
            }

            // Set Initial Pose
            this.setInitialPose();

            this.mujoco.mj_forward(this.mjModel, this.mjData!);
            this.renderSys.initScene(this.mjModel);
            this.ikSys.init(this.mjModel, isDouble);
            this.ikSys.syncToSite(this.mjData!);
            
            this.ikSys.target.quaternion.setFromEuler(new THREE.Euler(Math.PI, 0, 0));
            this.ikSys.target.position.set(0, 0, 0.45);

            this.firstIkEnable = true;
            
            this.sequenceAnimator.init(this.mjModel, isStacking, (addr) => getName(this.mjModel!, addr));
            
            this.startLoop();
        }
    }
    
    private setInitialPose() {
        if (!this.mjModel || !this.mjData) return;
        const initVals = [1.707, -1.754, 0.003, -2.702, 0.003, 0.951, 2.490, 0.000];
        
        for (let i = 0; i < Math.min(initVals.length, this.mjModel.nu); i++) {
            this.mjData.ctrl[i] = initVals[i];
            if (this.mjModel.actuator_trnid[2 * i + 1] === 1) {
                const jointId = this.mjModel.actuator_trnid[2 * i];
                if (jointId >= 0 && jointId < this.mjModel.njnt) {
                    const qposAdr = this.mjModel.jnt_qposadr[jointId];
                    this.mjData.qpos[qposAdr] = initVals[i];
                }
            }
        }
    }

    private randomizeStrawberries() {
        if (!this.mjModel || !this.mjData) return;
        
        const treePos = { x: 0.6, y: 0.4, z: 0 };
        // Define branches with their relative positions, directions, and lengths
        const branches = [
            { pos: { x: 0.1, y: 0, z: 0.2 }, dir: { x: 1, y: 0, z: 0 }, len: 0.15 },
            { pos: { x: -0.1, y: 0, z: 0.3 }, dir: { x: -1, y: 0, z: 0 }, len: 0.15 },
            { pos: { x: 0, y: 0.1, z: 0.4 }, dir: { x: 0, y: 1, z: 0 }, len: 0.15 },
            { pos: { x: 0, y: -0.1, z: 0.5 }, dir: { x: 0, y: -1, z: 0 }, len: 0.15 },
            { pos: { x: 0.15, y: 0.1, z: 0.35 }, dir: { x: 0.7, y: 0.7, z: 0 }, len: 0.1 },
            { pos: { x: -0.15, y: -0.1, z: 0.45 }, dir: { x: -0.7, y: -0.7, z: 0 }, len: 0.1 },
            { pos: { x: 0.05, y: 0.05, z: 0.55 }, dir: { x: 0.3, y: 0.3, z: 1 }, len: 0.05 }, // Top branch
        ];

        for (let i = 0; i < this.mjModel.nbody; i++) {
            const name = getName(this.mjModel, this.mjModel.name_bodyadr[i]);
            if (name.startsWith('strawberry')) {
                // Truly random branch selection
                const branch = branches[Math.floor(Math.random() * branches.length)];

                // Random position along the branch with some jitter
                const t = Math.random() * branch.len;
                const jitterX = (Math.random() - 0.5) * 0.03;
                const jitterY = (Math.random() - 0.5) * 0.03;
                const jitterZ = (Math.random() - 0.5) * 0.02;

                const x = treePos.x + branch.pos.x + branch.dir.x * t + jitterX;
                const y = treePos.y + branch.pos.y + branch.dir.y * t + jitterY;
                const z = treePos.z + branch.pos.z + branch.dir.z * t - 0.03 + jitterZ; // Hang below branch
                
                const jntIdVal = this.mjModel.body_jntadr[i];
                if (jntIdVal >= 0) {
                    const qp = this.mjModel.jnt_qposadr[jntIdVal];
                    this.mjData.qpos[qp] = x;
                    this.mjData.qpos[qp + 1] = y;
                    this.mjData.qpos[qp + 2] = Math.max(0.05, z); // Ensure not below ground
                    
                    // Random orientation for each strawberry
                    const quat = new THREE.Quaternion().setFromEuler(
                        new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
                    );
                    this.mjData.qpos[qp + 3] = quat.w;
                    this.mjData.qpos[qp + 4] = quat.x;
                    this.mjData.qpos[qp + 5] = quat.y;
                    this.mjData.qpos[qp + 6] = quat.z;
                }
            }
        }
    }

    private startLoop() {
        if (this.frameId) cancelAnimationFrame(this.frameId);

        const loop = () => {
            if (!this.mjModel || !this.mjData) {
                 this.frameId = requestAnimationFrame(loop);
                 return;
            }

            this.dragStateManager.update();
            if (this.draggedBodyId() !== null) this.mjData.xfrc_applied.fill(0);
            if (this.dragStateManager.active && this.dragStateManager.physicsObject) {
                this.applyDragForce();
            }
            
            if (this.gizmoAnim.active) {
                const now = performance.now();
                const elapsed = now - this.gizmoAnim.startTime;
                const t = Math.min(elapsed / this.gizmoAnim.duration, 1.0);
                const ease = 1 - Math.pow(1 - t, 3);
                
                this.ikSys.target.position.lerpVectors(this.gizmoAnim.startPos, this.gizmoAnim.endPos, ease);
                this.ikSys.target.quaternion.slerpQuaternions(this.gizmoAnim.startRot, this.gizmoAnim.endRot, ease);
                
                if (t >= 1.0) {
                    this.gizmoAnim.active = false;
                }
            }

            if (!this.paused) {
                this.updateMobileBase();

                if (this.manualControlEnabled) {
                    if (this.gripperActuatorId !== -1) {
                        this.mjData.ctrl[this.gripperActuatorId] = this.manualGripStrength;
                    }
                    this.syncIkState();
                    this.ikSys.update(this.mjModel, this.mjData);
                } else if (this.sequenceAnimator.running) {
                    this.sequenceAnimator.update((1/60) * this.speedMultiplier, this.ikSys.target, this.mjData, this.gripperActuatorId, this.ikSys);
                    this.setIkEnabled(false);
                } else {
                     this.syncIkState();
                     this.ikSys.update(this.mjModel, this.mjData);
                }

                const startSimTime = this.mjData.time;
                // Allow simulation to run faster than real-time based on speedMultiplier
                while (this.mjData.time - startSimTime < (1.0 / 60.0) * this.speedMultiplier) {
                    this.mujoco.mj_step(this.mjModel, this.mjData);
                }
            }

            this.renderSys.update(this.mjData, this.renderSys.contactMarkers.visible);
            this.updateOverripeEffects();
            this.frameId = requestAnimationFrame(loop);
        };
        this.frameId = requestAnimationFrame(loop);
    }

    private draggedBodyId(): number | null { 
        return this.dragStateManager.active && this.dragStateManager.physicsObject ? this.dragStateManager.physicsObject.userData.bodyID : null; 
    }

    private applyDragForce() {
        if (!this.mjData) return;
        const bodyId = this.draggedBodyId()!;
        const force = new THREE.Vector3().subVectors(this.dragStateManager.currentWorld, this.dragStateManager.worldHit).multiplyScalar(1.5);
        if (force.lengthSq() > 25) force.setLength(5.0); 
        
        const bodyPos = new THREE.Vector3().fromArray(this.mjData.xpos, bodyId * 3);
        const leverArm = new THREE.Vector3().subVectors(this.dragStateManager.worldHit, bodyPos);
        const torque = leverArm.cross(force);

        this.mjData.xfrc_applied.set([force.x, force.y, force.z, torque.x, torque.y, torque.z], bodyId * 6);
    }

    private updateMobileBase() {
        if (!this.mjData || this.wheelActuatorIds.length < 4) return;
        
        let forward = 0;
        let turn = 0;
        
        const keys = this.renderSys.getKeyStates();
        if (keys['KeyW'] || keys['ArrowUp']) forward += 1;
        if (keys['KeyS'] || keys['ArrowDown']) forward -= 1;
        if (keys['KeyA'] || keys['ArrowLeft']) turn += 1;
        if (keys['KeyD'] || keys['ArrowRight']) turn -= 1;
        
        const speed = 2.0;
        const turnSpeed = 1.5;
        
        const vL = forward * speed + turn * turnSpeed;
        const vR = forward * speed - turn * turnSpeed;
        
        // drive_fl, drive_fr, drive_rl, drive_rr
        this.mjData.ctrl[this.wheelActuatorIds[0]] = vL;
        this.mjData.ctrl[this.wheelActuatorIds[1]] = vR;
        this.mjData.ctrl[this.wheelActuatorIds[2]] = vL;
        this.mjData.ctrl[this.wheelActuatorIds[3]] = vR;
    }

    private updateOverripeEffects() {
        if (!this.mjModel || !this.mjData) return;

        const heldId = this.sequenceAnimator.getHeldItemId();
        const isGrasping = this.sequenceAnimator.isActivelyGrasping();

        // Reset all scales first (or we could be more selective)
        // For performance, we only reset if they were changed
        
        for (let i = 0; i < this.mjModel.nbody; i++) {
            const name = getName(this.mjModel, this.mjModel.name_bodyadr[i]);
            if (name.includes('overripe')) {
                if (isGrasping && heldId === i) {
                    // Squish effect: scale down on one axis or overall
                    this.renderSys.setBodyScale(i, new THREE.Vector3(0.8, 0.8, 1.1)); // Squished and elongated
                    
                    // Residue trail
                    this.residueTimer++;
                    if (this.residueTimer % 10 === 0) {
                        const pos = new THREE.Vector3(
                            this.mjData.xpos[i * 3],
                            this.mjData.xpos[i * 3 + 1],
                            this.mjData.xpos[i * 3 + 2]
                        );
                        this.renderSys.addResidue(pos, 0x440000); // Dark sticky red
                    }
                } else {
                    this.renderSys.setBodyScale(i, null); // Reset
                }
            }
        }
    }
    
    private syncIkState() {
        const shouldCalculate = this.userIkEnabled;
        const shouldShowGizmo = this.userIkEnabled && !this.gizmoAnim.active && !this.sequenceAnimator.running; 
        
        this.ikSys.setCalculating(shouldCalculate);
        this.ikSys.setGizmoVisible(shouldShowGizmo);
        
        if (this.sequenceAnimator.running) {
            this.ikSys.setTargetVisible(true);
        } else if(shouldCalculate) {
            this.ikSys.setTargetVisible(true);
        }
    }

    moveIkTargetTo(pos: THREE.Vector3, duration = 0) {
        if (!this.userIkEnabled) {
            this.setIkEnabled(true);
        }
        
        const targetPos = new THREE.Vector3(pos.x, pos.y, pos.z + 0.05);
        const targetRot = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));

        if (duration > 0) {
            this.gizmoAnim.active = true;
            this.gizmoAnim.startPos.copy(this.ikSys.target.position);
            this.gizmoAnim.endPos.copy(targetPos);
            this.gizmoAnim.startRot.copy(this.ikSys.target.quaternion);
            this.gizmoAnim.endRot.copy(targetRot);
            this.gizmoAnim.startTime = performance.now();
            this.gizmoAnim.duration = duration;
        } else {
            this.gizmoAnim.active = false;
            this.ikSys.target.position.copy(targetPos);
            this.ikSys.target.quaternion.copy(targetRot);
        }
    }

    pickupItems(positions: THREE.Vector3[], markerIds: number[], labels?: string[], onFinished?: () => void) {
        if (this.sequenceAnimator && this.mjData) {
            this.ikSys.syncToSite(this.mjData);
            this.sequenceAnimator.start(
                this.ikSys.target, 
                this.mjData, 
                this.ikSys, 
                { positions, markerIds, labels }, 
                (markerId) => {
                    this.renderSys.removeMarkerById(markerId);
                },
                onFinished
            );
            this.setIkEnabled(false);
        }
    }

    reset() {
        if (!this.mjModel || !this.mjData) return;
        this.renderSys.clearErMarkers();
        this.renderSys.clearResidue();
        this.gizmoAnim.active = false;
        this.sequenceAnimator.reset(); 
        this.mujoco.mj_resetData(this.mjModel, this.mjData);
        this.setInitialPose();
        this.randomizeStrawberries(); 
        this.mujoco.mj_forward(this.mjModel, this.mjData); 
        this.ikSys.syncToSite(this.mjData);
        
        this.ikSys.target.quaternion.setFromEuler(new THREE.Euler(Math.PI, 0, 0));
        this.ikSys.target.position.set(0, 0, 0.45);
        this.ikSys.target.userData.spherical = { theta: 0, phi: 180 };
        this.firstIkEnable = true;
    }
    
    togglePause() { return this.paused = !this.paused; }
    
    setIkEnabled(enabled: boolean) {
        this.userIkEnabled = enabled;
        this.syncIkState();
        if (enabled && this.mjData && !this.gizmoAnim.active && !this.sequenceAnimator.running) {
            if (this.firstIkEnable) {
                this.ikSys.target.quaternion.setFromEuler(new THREE.Euler(Math.PI, 0, 0));
                this.ikSys.target.position.set(0, 0, 0.45);
                this.firstIkEnable = false;
            } else {
                this.ikSys.syncToSite(this.mjData);
            }
        }
    }
    
    setSpeedMultiplier(speed: number) {
        this.speedMultiplier = speed;
    }

    setManualControlEnabled(enabled: boolean) {
        this.manualControlEnabled = enabled;
        if (enabled) {
            this.setIkEnabled(true);
            this.sequenceAnimator.stop();
        }
    }

    setManualGripStrength(strength: number) {
        this.manualGripStrength = strength;
    }

    updateManualPosition(axis: 'x' | 'y' | 'z', value: number) {
        if (this.ikSys.target) {
            this.ikSys.target.position[axis] = value;
        }
    }

    updateManualOrientation(axis: 'theta' | 'phi', value: number) {
        if (!this.ikSys.target) return;

        // We store the current spherical state in userData to allow incremental updates
        if (!this.ikSys.target.userData.spherical) {
            this.ikSys.target.userData.spherical = { theta: 0, phi: 180 };
        }
        this.ikSys.target.userData.spherical[axis] = value;

        const { theta, phi } = this.ikSys.target.userData.spherical;
        
        // Convert degrees to radians
        const thetaRad = (theta * Math.PI) / 180;
        const phiRad = (phi * Math.PI) / 180;

        // Create a direction vector from spherical coordinates
        // x = sin(phi) * cos(theta)
        // y = sin(phi) * sin(theta)
        // z = cos(phi)
        const dir = new THREE.Vector3(
            Math.sin(phiRad) * Math.cos(thetaRad),
            Math.sin(phiRad) * Math.sin(thetaRad),
            Math.cos(phiRad)
        );

        // We want the gripper's Z-axis to point in 'dir'
        // The default "down" orientation is Euler(PI, 0, 0)
        // We can use a lookAt matrix to align the Z axis
        const up = new THREE.Vector3(0, 0, 1);
        if (Math.abs(dir.dot(up)) > 0.99) {
            up.set(0, 1, 0); // Avoid gimbal lock when pointing straight up/down
        }
        
        const matrix = new THREE.Matrix4();
        matrix.lookAt(new THREE.Vector3(0, 0, 0), dir, up);
        
        // lookAt aligns the -Z axis by default in Three.js
        // But our gripper points along its +Z axis (usually)
        // Let's adjust if needed. Actually, MuJoCo's Franka model 
        // usually has the site oriented such that Z points out of the flange.
        
        // Let's use a simpler approach: Euler angles
        // Theta is rotation around Z
        // Phi is rotation around Y (tilt)
        const q = new THREE.Quaternion();
        const azimuth = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), thetaRad);
        const polar = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), phiRad);
        
        // Combine: first polar tilt, then azimuth rotation
        q.multiplyQuaternions(azimuth, polar);
        
        this.ikSys.target.quaternion.copy(q);
    }

    enterGameMode() {
        this.renderSys.gameControls.lock();
    }
    
    getGizmoStats() { return this.ikSys.calculating && this.ikSys.target ? { pos: this.ikSys.target.position.clone(), rot: new THREE.Euler().setFromQuaternion(this.ikSys.target.quaternion) } : null; }
    
    dispose() {
        if (this.frameId) cancelAnimationFrame(this.frameId);
        this.dragStateManager.dispose(); 
        this.selectionManager.dispose(); 
        this.renderSys.dispose(); 
        this.ikSys.dispose();
        if (this.mjvOption) this.mjvOption.delete(); 
        if (this.mjModel) this.mjModel.delete(); 
        if (this.mjData) this.mjData.delete();
        try { this.mujoco.FS.unmount('/working'); } catch (e) { /* ignore */ }
    }
}