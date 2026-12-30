varying vec3 vSurface, vNormal;
void main(){
  vSurface=position;
  vNormal=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
