// Dots that follow the pointer and fall. Load it with "Load a .js file", then Run.
const dots = [];

return {
  frame(dt) {
    const { ctx, width, height, accent } = stage;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = accent;
    for (const dot of dots) {
      dot.age += dt;
      ctx.globalAlpha = Math.max(0, 1 - dot.age / 2);
      ctx.fillRect(dot.x, dot.y + dot.age * 40, 4, 4);
    }
    while (dots.length > 0 && dots[0].age > 2) dots.shift();
  },
  move(x, y) {
    dots.push({ x, y, age: 0 });
  },
};
