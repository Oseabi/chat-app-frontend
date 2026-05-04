import { useState, useEffect, useRef } from 'react'
import { useAuth } from '../context/AuthContext'
import { useSocket } from '../context/SocketContext'
import api from '../api'

export default function Chat() {
  const { user, logout } = useAuth()
  const { socket, onlineUsers, connected } = useSocket()
  const [rooms, setRooms] = useState([])
  const [activeRoom, setActiveRoom] = useState(null)
  const [messages, setMessages] = useState([])
  const [newMessage, setNewMessage] = useState('')
  const [typingUsers, setTypingUsers] = useState([])
  const [showNewRoom, setShowNewRoom] = useState(false)
  const [newRoomName, setNewRoomName] = useState('')
  const [newRoomDesc, setNewRoomDesc] = useState('')
  const messagesEndRef = useRef(null)
  const typingTimeoutRef = useRef(null)

  useEffect(() => {
    fetchRooms()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!socket) return

    socket.on('new_message', (message) => {
      if (message.room_id === activeRoom?.id) {
        setMessages(prev => [...prev, message])
      }
    })

    socket.on('user_typing', ({ userId, name }) => {
      if (userId !== user.id) {
        setTypingUsers(prev => {
          if (prev.find(u => u.userId === userId)) return prev
          return [...prev, { userId, name }]
        })
      }
    })

    socket.on('user_stopped_typing', ({ userId }) => {
      setTypingUsers(prev => prev.filter(u => u.userId !== userId))
    })

    socket.on('user_joined', ({ name, roomId }) => {
      if (roomId === activeRoom?.id) {
        setMessages(prev => [...prev, {
          id: Date.now(),
          system: true,
          content: `${name} joined the room`,
          created_at: new Date().toISOString()
        }])
      }
    })

    socket.on('user_left', ({ name, roomId }) => {
      if (roomId === activeRoom?.id) {
        setMessages(prev => [...prev, {
          id: Date.now(),
          system: true,
          content: `${name} left the room`,
          created_at: new Date().toISOString()
        }])
      }
    })

    return () => {
      socket.off('new_message')
      socket.off('user_typing')
      socket.off('user_stopped_typing')
      socket.off('user_joined')
      socket.off('user_left')
    }
  }, [socket, activeRoom, user])

  const fetchRooms = async () => {
    try {
      const res = await api.get('/rooms')
      setRooms(res.data.rooms)
    } catch (error) {
      console.error('Fetch rooms error:', error)
    }
  }

  const joinRoom = async (room) => {
    if (activeRoom) {
      socket?.emit('leave_room', activeRoom.id)
    }
    setActiveRoom(room)
    setMessages([])
    setTypingUsers([])
    socket?.emit('join_room', room.id)
    try {
      const res = await api.get(`/messages/${room.id}`)
      setMessages(res.data.messages)
    } catch (error) {
      console.error('Fetch messages error:', error)
    }
  }

  const sendMessage = (e) => {
    e.preventDefault()
    if (!newMessage.trim() || !activeRoom || !socket) return
    socket.emit('send_message', {
      roomId: activeRoom.id,
      content: newMessage.trim()
    })
    socket.emit('typing_stop', activeRoom.id)
    setNewMessage('')
  }

  const handleTyping = (e) => {
    setNewMessage(e.target.value)
    if (!socket || !activeRoom) return
    socket.emit('typing_start', activeRoom.id)
    clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing_stop', activeRoom.id)
    }, 1500)
  }

  const createRoom = async (e) => {
    e.preventDefault()
    if (!newRoomName.trim()) return
    try {
      await api.post('/rooms', { name: newRoomName, description: newRoomDesc })
      setNewRoomName('')
      setNewRoomDesc('')
      setShowNewRoom(false)
      fetchRooms()
    } catch (error) {
      alert(error.response?.data?.message || 'Could not create room')
    }
  }

  const formatTime = (dateStr) => {
    return new Date(dateStr).toLocaleTimeString('en-ZA', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const isOnline = (userId) => onlineUsers.some(u => u.id === userId)

  return (
    <div className="chat-shell">

      <aside className="chat-sidebar">
        <div className="sidebar-header">
          <span className="brand">ChatFlow</span>
          <div className={`connection-dot ${connected ? 'online' : 'offline'}`} title={connected ? 'Connected' : 'Disconnected'} />
        </div>

        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <span>Rooms</span>
            <button className="icon-btn" onClick={() => setShowNewRoom(!showNewRoom)}>+</button>
          </div>

          {showNewRoom && (
            <form className="new-room-form" onSubmit={createRoom}>
              <input
                placeholder="Room name"
                value={newRoomName}
                onChange={e => setNewRoomName(e.target.value)}
                required
              />
              <input
                placeholder="Description (optional)"
                value={newRoomDesc}
                onChange={e => setNewRoomDesc(e.target.value)}
              />
              <button type="submit" className="btn-primary btn-sm">Create</button>
            </form>
          )}

          <div className="rooms-list">
            {rooms.map(room => (
              <div
                key={room.id}
                className={`room-item ${activeRoom?.id === room.id ? 'active' : ''}`}
                onClick={() => joinRoom(room)}
              >
                <div className="room-name"># {room.name}</div>
                <div className="room-meta">{room.message_count} messages</div>
              </div>
            ))}
          </div>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <span>Online — {onlineUsers.length}</span>
          </div>
          <div className="online-list">
            {onlineUsers.map(u => (
              <div key={u.id} className="online-user">
                <div className="online-dot" />
                <span>{u.name}{u.id === user.id ? ' (you)' : ''}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="user-info">
            <div className="user-avatar">{user.name.charAt(0).toUpperCase()}</div>
            <span className="user-name">{user.name}</span>
          </div>
          <button className="btn-secondary btn-sm" onClick={logout}>Sign out</button>
        </div>
      </aside>

      <main className="chat-main">
        {!activeRoom ? (
          <div className="no-room">
            <div className="no-room-title">Select a room to start chatting</div>
            <div className="no-room-sub">Choose a room from the sidebar or create a new one</div>
          </div>
        ) : (
          <>
            <div className="chat-header">
              <div>
                <div className="chat-room-name"># {activeRoom.name}</div>
                {activeRoom.description && (
                  <div className="chat-room-desc">{activeRoom.description}</div>
                )}
              </div>
            </div>

            <div className="messages-container">
              {messages.map((msg) => (
                msg.system ? (
                  <div key={msg.id} className="system-message">{msg.content}</div>
                ) : (
                  <div key={msg.id} className={`message ${msg.user_id === user.id ? 'own' : ''}`}>
                    <div className="message-header">
                      <span className="message-author">{msg.user_id === user.id ? 'You' : msg.user_name}</span>
                      <span className="message-time">{formatTime(msg.created_at)}</span>
                    </div>
                    <div className="message-content">{msg.content}</div>
                  </div>
                )
              ))}
              {typingUsers.length > 0 && (
                <div className="typing-indicator">
                  {typingUsers.map(u => u.name).join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form className="message-form" onSubmit={sendMessage}>
              <input
                type="text"
                placeholder={`Message #${activeRoom.name}`}
                value={newMessage}
                onChange={handleTyping}
                autoFocus
              />
              <button type="submit" className="btn-primary" disabled={!newMessage.trim()}>Send</button>
            </form>
          </>
        )}
      </main>

    </div>
  )
}