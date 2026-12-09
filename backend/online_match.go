package main

import "math"

const (
	matchTarget   = 11
	onlineStep    = 1.0 / 120
	gravity       = 6.6
	paddleZ       = 1.55
	paddleLimit   = 0.92
	ballRadius    = 0.04
	halfLength    = 1.8
	netHeight     = 0.2
	swingDuration = 0.30
	readyHeight   = 0.49
)

type courtPosition struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type strokeContact struct {
	courtPosition
	TimeLeft float64 `json:"timeLeft"`
}

type onlinePaddle struct {
	X             float64        `json:"x"`
	Y             float64        `json:"y"`
	BodyX         float64        `json:"bodyX"`
	SwingTime     float64        `json:"swingTime"`
	Stroke        string         `json:"stroke"`
	StrokeContact *strokeContact `json:"strokeContact"`
	target        *float64
}

type onlineBall struct {
	courtPosition
	VX            float64 `json:"vx"`
	VY            float64 `json:"vy"`
	VZ            float64 `json:"vz"`
	Hitter        int     `json:"hitter"`
	Bounced       bool    `json:"bounced"`
	NetHit        bool    `json:"netHit"`
	Contact       string  `json:"contact"`
	ShotAge       float64 `json:"shotAge"`
	TrailStartAge float64 `json:"trailStartAge"`
}

type onlineEffect struct {
	courtPosition
	Contact string  `json:"contact,omitempty"`
	Time    float64 `json:"time"`
}

type onlineMatch struct {
	Score       [2]int          `json:"score"`
	Server      int             `json:"server"`
	PointWinner int             `json:"pointWinner"`
	Winner      int             `json:"winner"`
	Reason      string          `json:"reason"`
	Rally       int             `json:"rally"`
	Round       int             `json:"round"`
	Shot        int             `json:"shot"`
	Paddles     [2]onlinePaddle `json:"paddles"`
	Ball        *onlineBall     `json:"ball"`
	Bounce      *onlineEffect   `json:"bounce"`
	Impact      *onlineEffect   `json:"impact"`
	Hits        uint64          `json:"hits"`
	Bounces     uint64          `json:"bounces"`
	wait        float64
}

func newOnlineMatch(round int) onlineMatch {
	match := onlineMatch{Round: round, Server: round % 2, PointWinner: -1, Winner: -1, wait: 0.85}
	for i := range match.Paddles {
		match.Paddles[i] = onlinePaddle{Y: readyHeight, BodyX: side(i) * 0.12, Stroke: "forehand"}
	}
	return match
}

// Each player sees their own end of the court at positive Z.
func side(seat int) float64 { return 1 - 2*float64(seat) }

func clampOnline(value, min, max float64) float64 { return math.Max(min, math.Min(max, value)) }

func serveFor(score [2]int, first int) int {
	total := score[0] + score[1]
	if score[0] >= 10 && score[1] >= 10 {
		return (first + total - 20) % 2
	}
	return (first + total/2) % 2
}

func (m *onlineMatch) award(winner int, reason string) {
	m.Ball = nil
	m.PointWinner = winner
	m.Reason = reason
	m.Score[winner]++
	if m.Score[winner] >= matchTarget && m.Score[winner]-m.Score[1-winner] >= 2 {
		m.Winner = winner
		return
	}
	m.Server = serveFor(m.Score, m.Round%2)
	m.wait = 0.95
}

func (m *onlineMatch) forfeit(winner int) {
	m.Ball = nil
	m.Winner = winner
	m.Reason = "forfeit"
}

func (m *onlineMatch) input(seat int, x, target *float64, swing bool) {
	paddle := &m.Paddles[seat]
	sign := side(seat)
	if x != nil {
		paddle.X = sign * *x
	}
	if !swing || paddle.SwingTime > 0 || m.Ball == nil {
		return
	}
	intercept := paddle.X
	ball := m.Ball
	if ball.Hitter != seat && !ball.NetHit && ball.VZ*sign > 0 {
		intercept = ball.X + ball.VX*math.Max(0, (paddleZ*sign-ball.Z)/ball.VZ)
	}
	offset := intercept - paddle.BodyX
	if math.Abs(offset) <= 0.22 {
		offset = intercept
	}
	paddle.Stroke = "forehand"
	if offset*sign > 0 {
		paddle.Stroke = "backhand"
	}
	paddle.StrokeContact = nil
	paddle.SwingTime = swingDuration
	paddle.target = target
}

func (b *onlineBall) aim(x, y, z, flight float64) {
	b.VX = (x - b.X) / flight
	b.VY = (y-b.Y)/flight + gravity*flight/2
	b.VZ = (z - b.Z) / flight
}

func (m *onlineMatch) serve() {
	paddle := &m.Paddles[m.Server]
	sign := side(m.Server)
	ball := &onlineBall{courtPosition: courtPosition{paddle.X, 0.61, paddleZ * sign}, Hitter: m.Server}
	ball.aim(-paddle.X*0.35, ballRadius, -0.8*sign, 1.05)
	paddle.SwingTime = swingDuration
	paddle.Stroke = "forehand"
	paddle.StrokeContact = &strokeContact{ball.courtPosition, swingDuration}
	m.Ball = ball
	m.PointWinner = -1
	m.Reason = ""
	m.Rally = 0
	m.Shot++
	m.Hits++
}

func (m *onlineMatch) returnBall() {
	ball := m.Ball
	seat := 1 - ball.Hitter
	sign := side(seat)
	paddle := &m.Paddles[seat]
	depth := math.Abs(ball.Z-paddleZ*sign) / 0.50
	offset := (ball.X - paddle.X) / 0.50
	if !ball.Bounced || ball.NetHit || depth > 1 || math.Abs(offset) > 1 ||
		paddle.SwingTime <= swingDuration-0.20 || paddle.StrokeContact != nil {
		return
	}
	quality := 1 - math.Abs(offset)*0.75 - depth*0.35
	targetX := ball.X*0.55 + offset*0.22
	targetY, targetZ, speed := ballRadius, -1.11, 3.6
	ball.Contact = "good"
	switch {
	case quality >= 0.80:
		ball.Contact = "perfect"
		targetX = -ball.X*0.84 + offset*0.75
		targetZ, speed = -1.63, 5.65
	case quality < 0.30:
		ball.Contact = "weak"
		targetY, targetZ = (ballRadius+netHeight)/2, ballRadius
	}
	if paddle.target != nil {
		targetX = *paddle.target * sign
	}
	targetZ *= sign
	ball.aim(clampOnline(targetX, -0.82, 0.82), targetY, targetZ, math.Abs(ball.Z-targetZ)/speed)
	ball.Hitter = seat
	ball.Bounced = false
	ball.ShotAge, ball.TrailStartAge = 0, 0
	paddle.Y = ball.Y
	paddle.StrokeContact = &strokeContact{ball.courtPosition, paddle.SwingTime}
	m.Impact = &onlineEffect{courtPosition: ball.courtPosition, Contact: ball.Contact, Time: 0.24}
	m.Rally++
	m.Shot++
	m.Hits++
}

func (m *onlineMatch) endBall(reason string) {
	winner := 1 - m.Ball.Hitter
	if m.Ball.Bounced {
		winner = m.Ball.Hitter
	}
	m.award(winner, reason)
}

func (m *onlineMatch) step() {
	if m.Winner >= 0 {
		return
	}
	for seat := range m.Paddles {
		paddle := &m.Paddles[seat]
		paddle.SwingTime = math.Max(0, paddle.SwingTime-onlineStep)
		body := paddle.X + side(seat)*0.12
		paddle.BodyX = body + clampOnline((paddle.BodyX-body)*math.Exp(-onlineStep*13), -0.28, 0.28)
		height := readyHeight
		if ball := m.Ball; ball != nil && ball.Hitter != seat && ball.Bounced && !ball.NetHit &&
			math.Abs(ball.Z-paddleZ*side(seat)) <= 0.70 {
			height = ball.Y
		}
		paddle.Y += (height - paddle.Y) * onlineStep * 16
	}
	for _, effect := range []**onlineEffect{&m.Bounce, &m.Impact} {
		if *effect != nil {
			(*effect).Time -= onlineStep
			if (*effect).Time <= 0 {
				*effect = nil
			}
		}
	}
	if m.Ball == nil {
		m.wait -= onlineStep
		if m.wait <= 0 {
			m.serve()
		}
		return
	}
	ball := m.Ball
	prev, prevVY := ball.courtPosition, ball.VY
	ball.X += ball.VX * onlineStep
	ball.Y += ball.VY*onlineStep - gravity*onlineStep*onlineStep/2
	ball.Z += ball.VZ * onlineStep
	ball.VY -= gravity * onlineStep
	ball.ShotAge += onlineStep

	netFace := math.Copysign(ballRadius, prev.Z)
	if math.Abs(prev.Z) >= ballRadius && (ball.Z-netFace)*netFace <= 0 && prev.Z != ball.Z {
		t := (netFace - prev.Z) / (ball.Z - prev.Z)
		x, y := prev.X+(ball.X-prev.X)*t, prev.Y+(ball.Y-prev.Y)*t
		if math.Abs(x) <= 1+ballRadius && y >= ballRadius && y-ballRadius <= netHeight {
			m.endBall("net")
			return
		}
	}
	if prev.Y >= ballRadius && ball.Y < ballRadius {
		t := (prev.Y - ballRadius) / (prev.Y - ball.Y)
		x, z := prev.X+(ball.X-prev.X)*t, prev.Z+(ball.Z-prev.Z)*t
		if math.Abs(x) > 1 || math.Abs(z) > halfLength || z*side(ball.Hitter) >= 0 {
			m.endBall("out")
			return
		}
		m.Bounce = &onlineEffect{courtPosition: courtPosition{x, ballRadius, z}, Time: 0.28}
		m.Bounces++
		if ball.Bounced {
			m.endBall("double bounce")
			return
		}
		ball.Y = ballRadius
		ball.VY = -(prevVY - gravity*onlineStep*t) * 0.76
		ball.Bounced = true
		ball.TrailStartAge = ball.ShotAge
	}
	m.returnBall()
	if math.Abs(ball.Z) > 2.12 {
		m.endBall("out")
	}
}
