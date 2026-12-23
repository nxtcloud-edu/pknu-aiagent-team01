import { memo, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as T from 'three';

const skin = '#edac85', hair = '#28232a', suit = '#253650';
const sides = [-1, 1];

function Oval({ p, s, color, ...props }) {
  return <mesh position={p} scale={s} {...props}>
    <sphereGeometry args={[1, 40, 28]} />
    <meshStandardMaterial color={color} />
  </mesh>;
}

function Line({ points, width, color, ...props }) {
  const curve = useMemo(() => new T.CatmullRomCurve3(points.map(v => new T.Vector3(...v))), [points]);
  return <mesh {...props}>
    <tubeGeometry args={[curve, 32, width, 10]} />
    <meshStandardMaterial color={color} />
  </mesh>;
}

// Horizontal cross sections [height, radius X, radius Z, center Z], from chin to crown.
const face = [
  [-1.07, .01, .01, .31], [-1.04, .25, .32, .31], [-.89, .48, .54, .18],
  [-.68, .66, .68, .095], [-.32, .78, .79, .04], [.04, .8, .81, 0],
  [.49, .81, .82, -.02], [.78, .73, .75, -.03], [1.11, .48, .52, -.05], [1.22, .01, .01, 0],
];

function HeadShape() {
  const geometry = useMemo(() => {
    const path = new T.CatmullRomCurve3(face.map(([y,x,z]) => new T.Vector3(x,y,z)), false, 'catmullrom');
    const offset = new T.CatmullRomCurve3(face.map(([y,,,z]) => new T.Vector3(0,y,z)), false, 'catmullrom');
    const geo = new T.SphereGeometry(1, 64, 64);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = geo.attributes.uv.getY(i);
      const {x,y,z} = path.getPoint(t);
      const angle = geo.attributes.uv.getX(i) * Math.PI * 2;
      pos.setXYZ(i, -x * Math.cos(angle), y, z * Math.sin(angle) + offset.getPoint(t).z);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);
  return <mesh geometry={geometry}><meshStandardMaterial color={skin} /></mesh>;
}

function Eye({ side, eyes, brows, pupils }) {
  return <group scale={[side,1,1]}>
    <Oval p={[.79,-.15,0]} s={[.139,.239,.15]} color={skin} />
    <Oval p={[.84,-.15,.115]} s={[.062,.144,.044]} color="#bd735d" />
    <group position={[.327,-.02,.747]} rotation-y={.38}>
      <group ref={el => { eyes.current[side] = el; }}>
        <Oval s={[.173,.086,.058]} color="#fff6ec" />
        <group ref={el => { pupils.current[side] = el; }}>
          <Oval p={[-.015,0,.05]} s={[.073,.079,.024]} color="#573a2c" />
          <Oval p={[-.015,0,.069]} s={[.045,.05,.012]} color="#191623" />
          <Oval p={[-.015-.023*side,.032,.08]} s={[.017,.017,.008]} color="white" />
        </group>
        <Line points={[[-.17,0,.025],[-.04,.083,.047],[.095,.07,.042],[.18,.012,.02]]} width={.012} color={hair} />
      </group>
      <group ref={el => { brows.current[side] = el; }} position={[0,.234,.024]}>
        <Line points={[[-.185,0,0],[-.02,.026,.01],[.11,.02,0],[.19,-.013,-.01]]} width={.035} color={hair} />
      </group>
    </group>
    <Line points={[[.075,.066,.94],[.14,.116,.935],[.58,.11,.83],[.647,.04,.81],[.58,-.2,.83],[.195,-.207,.927],[.075,.066,.94]]} width={.018} color="#302c31" />
    <Line points={[[.64,.05,.81],[.776,.046,.45],[.831,.042,0]]} width={.022} color="#302c31" />
    <Oval p={[.739,.327,0]} s={[.107,.43,.41]} color={hair} />
  </group>;
}

function Person({ phase, pressure, speech, puzzled, impatient }) {
  const head = useRef(), torso = useRef(), mouth = useRef(), eyes = useRef({}), brows = useRef({});
  const pupils = useRef({});
  const frown = useRef();
  const motion = useRef({ listen: 0, think: 0, ask: 0, closing: 0, surprise: 0, missingTime: 0, glance: 0, anger: 0, wait: 0 });
  useFrame(({clock}, dt) => {
    const t = clock.elapsedTime;
    const damp = (a,b,k=5) => T.MathUtils.damp(a,b,k,dt);
    const m = motion.current;
    if (phase === 'closing') m.closing = Math.min(.7, m.closing + dt);
    const bow = Math.sin(Math.PI*m.closing/.7);
    m.listen = damp(m.listen, Number(phase === 'recording'));
    m.think = damp(m.think, Number(['analyzing','finishing'].includes(phase)));
    m.ask = damp(m.ask, Number(Boolean(speech.current)));
    // 잠깐 움찔한 뒤 시선이 먼저 움직이고 고개가 따라간다.
    m.missingTime = puzzled ? m.missingTime + dt : 0;
    m.surprise = damp(m.surprise, Number(puzzled), puzzled ? 10 : 5);
    const surprise = m.surprise;
    const flinch = surprise * Math.exp(-m.missingTime * 3.6) * Number(puzzled);
    const scan = Math.max(0, m.missingTime - .38);
    const gaze = surprise * Math.tanh(2.5 * Math.sin(2.1 * scan));
    m.glance = damp(m.glance, gaze, 4);
    // 얼굴이 안 보일 때는 두리번거리고, 돌아와도 답변을 시작하지 않으면 고개를 젓는다.
    const annoyed = impatient && !puzzled;
    m.wait = annoyed ? m.wait + dt : 0;
    m.anger = damp(m.anger, Number(annoyed), 5);
    const anger = m.anger;
    const beat = m.wait % 5;
    const sigh = anger * Math.sin(Math.PI*Math.min(1, beat/1.6))**2;
    const shake = anger * Math.sin(10*beat) * Math.sin(Math.PI*Math.min(1, beat/1.25))**2;
    const stern = pressure ? (.46 + .54*m.ask)*(1-surprise)*(1-anger) : 0;
    const nod = Math.pow(Math.max(0,Math.sin(1.52*t)),10);
    torso.current.position.y = .014*Math.sin(2*t) + .05*sigh;
    torso.current.position.z = .32*anger - .18*sigh;
    torso.current.rotation.x = .048*stern + .026*m.listen + .085*bow - .16*flinch + .05*surprise + .09*anger;
    head.current.rotation.set(
      .018*Math.sin(t*3) + (m.listen*.115*nod + .14*m.think)*(1-surprise) + .19*Math.exp(-((t-.38)**2)/.045) + .26*bow - .23*flinch + .05*anger - .18*sigh,
      .038*Math.sin(t*1.32) + .24*m.think*(1-surprise) + .25*m.glance + .20*shake,
      .022*Math.sin(t*.91) - .038*m.listen + .14*surprise - .07*m.glance
    );
    const blink = Math.exp(-((Math.sin(t*.84+.55)*17)**2));
    for (const side of sides) {
      eyes.current[side].scale.y = (1-.19*stern+.32*surprise+.25*flinch-.34*anger-.23*sigh)*(1-.94*blink);
      pupils.current[side].scale.y = 1-.24*surprise;
      pupils.current[side].position.x = side*.042*gaze;
      brows.current[side].rotation.z = .26*stern + .08*m.think*side - .32*surprise + .54*anger;
      brows.current[side].position.y = .234 - .045*stern + .021*m.ask*Math.sin(t*4) + (.09+.035*side)*surprise + .06*flinch - .07*anger;
    }
    // Boundary events re-anchor the estimate. Browsers without them use syllable cadence.
    const cue = speech.current;
    let open = 0, round = 0;
    if (cue) {
      const beat = (performance.now()-cue.start)/176;
      const char = cue.text[cue.index + Math.floor(beat)] ?? '아';
      const vowel = Math.floor((char.charCodeAt(0)-0xac00)/28)%21;
      round = Number([8,9,10,11,12,13,14,15,16,17].includes(vowel));
      if (!/[\s,.?!]/.test(char)) open = (.25+.75*Math.sin(Math.PI*beat)**2)*(.84+.16*Math.sin(10*t));
    }
    open += (1-open)*(.52*surprise+.42*flinch);
    frown.current.scale.set(anger, anger, 1);
    frown.current.visible = anger > .02;
    mouth.current.visible = anger < .96;
    mouth.current.scale.y = damp(mouth.current.scale.y, 1+open*4.1, 32);
    mouth.current.scale.x = damp(mouth.current.scale.x, (1-.32*round*(1-surprise)-.55*surprise)*(1-anger), 22);
    mouth.current.position.y = -.574-.038*open;
    mouth.current.position.z = .804-.009*open;
  });
  return <group ref={torso}>
    <Oval p={[0,-2.16,-.11]} s={[1.68,1.45,.76]} color={suit} />
    <Oval p={[0,-.48,0]} s={[.395,.72,.394]} color="#d48c68" />
    <Oval p={[0,-1.56,.35]} s={[.58,.85,.34]} color="#edeff4" />
    <Oval p={[0,-1.65,.69]} s={[.121,.55,.063]} color="#245065" />
    <Oval p={[0,-1.139,.667]} s={[.131,.137,.095]} color="#315e70" />
    {sides.map(side => <group key={side} scale={[side,1,1]}>
      <Oval p={[1.312,-2,-.01]} s={[.42,.99,.59]} rotation-z={.35} color={suit}/>
      <Panel color="#fafaff" points={[[.38,-.65,.33],[.06,-1.03,.68],[.274,-1.33,.718],[.55,-.86,.47]]}/>
      <Panel color="#344967" points={[[.46,-.675,.41],[.79,-.87,.48],[.671,-1.06,.63],[.88,-1.127,.662],[.10,-2.12,.789]]}/>
    </group>)}
    <group ref={head} position={[0,.684,0]}>
      <HeadShape />
      <Oval p={[0,.65,-.206]} s={[.875,.731,.873]} color={hair} />
      <Oval p={[-.225,.947,.412]} s={[.704,.378,.459]} rotation-z={.28} color={hair} />
      <Oval p={[.55,.805,.362]} s={[.365,.305,.338]} rotation-z={-.68} color={hair} />
      {sides.map(side => <Eye key={side} side={side} eyes={eyes} brows={brows} pupils={pupils} />)}
      <Oval p={[0,-.153,.796]} s={[.091,.231,.112]} color={skin} />
      <Oval p={[0,-.303,.84]} s={[.132,.088,.119]} color={skin} />
      <Line points={[[-.08,.05,.94],[0,.078,.954],[.08,.05,.94]]} width={.018} color="#302c31" />
      <group ref={frown} position={[0,-.574,.816]} visible={false}>
        <Line points={[[-.2,-.075,-.048],[-.115,-.022,-.016],[0,0,0],[.115,-.022,-.016],[.2,-.075,-.048]]}
          width={.026} color="#733532" />
      </group>
      <group ref={mouth} position={[0,-.574,.804]}>
        <Oval s={[.213,.027,.029]} color="#a6524d" />
        <Oval p={[0,.002,.015]} s={[.193,.019,.023]} color="#522836" />
        <Oval p={[0,.013,.029]} s={[.137,.004,.007]} color="#fff8ee" />
      </group>
    </group>
  </group>;
}

function Panel({ points, color }) {
  const vertices = useMemo(() => {
    const triangles = T.ShapeUtils.triangulateShape(points.map(([x,y]) => new T.Vector2(x,y)), []);
    return new Float32Array(triangles.flatMap(t => t.flatMap(i => points[i])));
  }, [points]);
  return <mesh>
    <bufferGeometry onUpdate={g => g.computeVertexNormals()}>
      <bufferAttribute attach="attributes-position" args={[vertices,3]} />
    </bufferGeometry>
    <meshStandardMaterial color={color} side={T.DoubleSide} />
  </mesh>;
}

export default memo(function Interviewer(props) {
  const [lost, setLost] = useState(false);
  if (lost) return <div className="avatar">AI</div>;
  return <div className="office" aria-hidden="true">
    <div className="office-window" /><div className="office-print" />
    <Canvas dpr={[1,1.6]} camera={{position:[0,0,9], fov:31}}
      fallback={<div className="avatar">AI</div>}
      onCreated={({gl}) => gl.domElement.addEventListener('webglcontextlost', () => setLost(true), { once:true })}>
      <hemisphereLight intensity={1.8} color="#fffaff" groundColor="#ecd4c1" />
      <directionalLight position={[-4,5,6]} intensity={2.1} color="#fff5ea" />
      <directionalLight position={[3,3,-3]} intensity={3} color="#cae5ff" />
      <Oval p={[0,-1.46,-1]} s={[1.58,1.53,.31]} color="#362e2b" />
      <Person {...props} />
    </Canvas>
    <div className="desk" />
  </div>;
});
