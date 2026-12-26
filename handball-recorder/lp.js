document.querySelectorAll('.layer').forEach(function(layer) {
    var summary = layer.querySelector('summary');
    var body = layer.querySelector('.layer-body');
    if (!summary || !body) { return; }
    var running = null;

    summary.addEventListener('click', function(event) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }
        event.preventDefault();
        if (running) { running.cancel(); }

        var opening = !layer.open;
        if (opening) { layer.open = true; }
        var full = body.scrollHeight;

        running = body.animate(
            [{ height: (opening ? 0 : full) + 'px' }, { height: (opening ? full : 0) + 'px' }],
            { duration: 280, easing: 'ease' }
        );
        running.onfinish = function() {
            running = null;
            if (!opening) { layer.open = false; }
        };
    });
});

(function() {
    var roots = document.querySelectorAll('[data-demo]');
    if (!roots.length) { return; }
    Array.prototype.forEach.call(roots, function(root, i) {
        var load = function() {
            import('./demo/demo.js?i=' + i).then(function(m) { m.mount(root); });
        };
        if (!('IntersectionObserver' in window)) { load(); return; }
        var io = new IntersectionObserver(function(entries) {
            if (entries.some(function(e) { return e.isIntersecting; })) {
                io.disconnect();
                load();
            }
        }, { rootMargin: '300px' });
        io.observe(root);
    });
})();

document.querySelectorAll('.screens').forEach(function(screen) {
    var track = screen.querySelector('.screens-track');
    var dots = screen.querySelector('.screens-dots');
    var slides = Array.prototype.slice.call(track.querySelectorAll('.screens-slide'));
    if (slides.length < 2) {
        dots.remove();
        return;
    }
    slides.forEach(function(slide, i) {
        var focusSlide = function() {
            slide.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        };
        var dot = document.createElement('span');
        dot.className = 'dot' + (i === 0 ? ' active' : '');
        dot.addEventListener('click', focusSlide);
        dots.appendChild(dot);
        slide.style.cursor = 'pointer';
        slide.addEventListener('click', focusSlide);
    });
    function updateDots() {
        var maxScroll = track.scrollWidth - track.clientWidth;
        dots.style.display = maxScroll > 1 ? '' : 'none';
        var ratio = maxScroll > 0 ? track.scrollLeft / maxScroll : 0;
        var active = Math.round(ratio * (slides.length - 1));
        dots.querySelectorAll('.dot').forEach(function(d, i) {
            d.classList.toggle('active', i === active);
        });
        var trackCenter = track.scrollLeft + track.clientWidth / 2;
        var stride = slides[1].offsetLeft - slides[0].offsetLeft;
        slides.forEach(function(slide) {
            var dist = Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - trackCenter);
            var away = Math.min(1, dist / stride);
            slide.style.transform = 'scale(' + (1 - 0.1 * away) + ')';
        });
    }
    var ticking = false;
    track.addEventListener('scroll', function() {
        if (ticking) { return; }
        ticking = true;
        requestAnimationFrame(function() {
            ticking = false;
            updateDots();
        });
    });
    window.addEventListener('resize', updateDots);
    updateDots();
});
